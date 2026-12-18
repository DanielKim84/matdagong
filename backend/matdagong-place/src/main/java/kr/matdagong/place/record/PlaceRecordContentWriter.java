package kr.matdagong.place.record;

import static kr.matdagong.place.record.PlaceRecordModels.*;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.module.TasteTagDirectory;
import kr.matdagong.common.module.TasteTagDirectory.DirectoryTag;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.media.MediaModels.Photo;
import kr.matdagong.place.media.PlacePhotoService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * 기록 하나의 하위 내용(메뉴·태그·방문 조건·사진)을 요청 내용으로 바꿔 저장합니다.
 * 트랜잭션은 PlaceRecordService가 열고, 이 클래스는 그 안에서만 불립니다. DB가 멀리 있어 오가는 횟수를 줄이려고
 * 기존 행은 표마다 한 번만 읽어 메모리에서 확인하고, 여러 행 쓰기는 batchUpdate로 한 번에 보냅니다.
 */
@Component
class PlaceRecordContentWriter {
    private static final int MAX_TOTAL_PHOTO_BYTES = 20 * 1024 * 1024;
    /** 유지할 메뉴·사진을 새 순서로 다시 매기기 전에 잠시 옮겨 두는 순번입니다. (record_id, sort_no) 고유 제약과 겹치지 않게 합니다. */
    private static final int TEMPORARY_SORT_OFFSET = 1000;

    private static final int HEADLINE_MIN = AppRules.RECORD_HEADLINE_MIN;
    private static final int HEADLINE_MAX = AppRules.RECORD_HEADLINE_MAX;

    private final JdbcTemplate jdbc;
    private final PlacePhotoService photos;
    private final TasteTagDirectory tasteTags;

    PlaceRecordContentWriter(@PlaceDatabase JdbcTemplate jdbc, PlacePhotoService photos, TasteTagDirectory tasteTags) {
        this.jdbc = jdbc;
        this.photos = photos;
        this.tasteTags = tasteTags;
    }

    /**
     * DB에 쓰기 전에 요청을 확인합니다. 추천 이유 첫 줄(한 줄 추천)이 AppRules.RECORD_HEADLINE_MIN~MAX자인지, 태그와 매장 이용 조건이 태그 사전에 있고 분류마다 고를
     * 수 있는 수(관리자가 정하는 record_max) 이하인지, 하나만 고르는 묶음에서 둘을 고르지 않았는지, 새로 올린 사진(기존 사진 주소
     * 제외)의 전체 용량과 형식을 봅니다. 태그마다 사전에서 찾은 분류를 돌려주고 replaceContents가 그 분류로 저장합니다.
     */
    Map<String, TasteTagGroup> validate(CreatePlaceRecordRequest request) {
        // 한 줄 추천은 꼭 남깁니다(2026-12-11 사용자 결정). 화면은 한 줄 추천과 이야기를 줄바꿈으로 이어 보내므로 첫 줄을 봅니다.
        // 길이는 화면과 같은 값입니다(shared/app-rules.json).
        int headlineLength = request.reason().strip().split("\n", 2)[0].strip().length();
        if (headlineLength < HEADLINE_MIN || headlineLength > HEADLINE_MAX) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "한 줄 추천은 " + HEADLINE_MIN + "자 이상 " + HEADLINE_MAX + "자까지 입력해 주세요.");
        }
        Map<String, DirectoryTag> dictionary = new HashMap<>();
        List<String> tags = names(request.tags());
        List<String> conditions = names(request.visitConditions());
        if (!tags.isEmpty() || !conditions.isEmpty()) {
            for (DirectoryTag tag : tasteTags.tags()) dictionary.put(tag.name(), tag);
        }
        Map<String, TasteTagGroup> tagGroups = tagGroupsOf(tags, dictionary);
        validateVisitConditions(conditions, dictionary);
        long photoBytes = 0;
        for (String image : safe(request.photos())) {
            if (photos.recordPhotoId(image) == null) {
                photoBytes += photos.decode(image).bytes().length;
            }
        }
        for (MenuInput menu : safe(request.menus())) {
            if (photos.menuPhotoId(menu.photo()) == null) {
                photoBytes += photos.decode(menu.photo()).bytes().length;
            }
        }
        if (photoBytes > MAX_TOTAL_PHOTO_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "사진 전체 용량은 20MB 이하로 등록해 주세요.");
        }
        return tagGroups;
    }

    /** tagGroups는 validate가 돌려준 태그 → 분류입니다. */
    void replaceContents(UUID recordId, CreatePlaceRecordRequest request, Map<String, TasteTagGroup> tagGroups) {
        replaceMenus(recordId, safe(request.menus()));
        replaceTags(recordId, tagGroups);
        replaceVisitConditions(recordId, names(request.visitConditions()));
        replacePhotos(recordId, safe(request.photos()));
    }

    /**
     * 사진 주소를 다시 보낸 기존 메뉴는 사진을 유지한 채 이름·가격·순서만 바꾸고, 나머지 메뉴는 새로 저장합니다.
     * 다시 보낸 메뉴 사진은 이 기록의 메뉴여야 합니다(다른 기록의 사진을 끌어오지 못하게).
     * 사진만 새로 올린 메뉴는 새 행이 되지만, 빠진 기존 메뉴와 이름 · 가격이 같으면 그 기록일을 이어받습니다(사진만 바꿔도 "N개월 전
     * 기록"이 오늘로 바뀌지 않게, 2026-12-11 사용자 결정).
     */
    private void replaceMenus(UUID recordId, List<MenuInput> menus) {
        Map<UUID, String> existingKey = new HashMap<>();
        Map<UUID, OffsetDateTime> existingCheckedAt = new HashMap<>();
        jdbc.query(
                """
                SELECT menu_id, menu_name, price_amt, checked_dt
                FROM restaurant_record_menus WHERE record_id = ?
                """,
                rs -> {
                    UUID menuId = rs.getObject("menu_id", UUID.class);
                    existingKey.put(
                            menuId, menuKey(rs.getString("menu_name"), rs.getObject("price_amt", Integer.class)));
                    existingCheckedAt.put(menuId, rs.getObject("checked_dt", OffsetDateTime.class));
                },
                recordId);
        List<UUID> keptMenuIds = menus.stream()
                .map(menu -> photos.menuPhotoId(menu.photo()))
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        for (UUID menuId : keptMenuIds) {
            if (!existingKey.containsKey(menuId)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "다른 맛집의 메뉴 사진은 수정 기록에 넣을 수 없어요.");
            }
        }
        jdbc.update(
                "DELETE FROM restaurant_record_menus WHERE record_id = ? AND NOT (menu_id = ANY(?::uuid[]))",
                recordId,
                JdbcArrays.uuidParam(keptMenuIds));
        shiftSortOrder("restaurant_record_menus", recordId);
        // 빠진 기존 메뉴의 기록일입니다. 이름 · 가격이 같은 새 메뉴(사진만 바꾼 메뉴)가 한 번씩 이어받습니다.
        Map<String, OffsetDateTime> removedCheckedAt = new HashMap<>();
        existingKey.forEach((menuId, key) -> {
            if (!keptMenuIds.contains(menuId)) removedCheckedAt.putIfAbsent(key, existingCheckedAt.get(menuId));
        });

        List<Object[]> updates = new ArrayList<>();
        List<Object[]> inserts = new ArrayList<>();
        int index = 0;
        for (MenuInput menu : menus) {
            UUID existingMenuId = photos.menuPhotoId(menu.photo());
            if (existingMenuId != null) {
                String name = menu.name().trim();
                updates.add(new Object[] {name, menu.price(), name, menu.price(), index++, existingMenuId, recordId});
                continue;
            }
            // 메뉴 사진은 MenuInput에서 꼭 받습니다(화면 recordValidation menuStepError와 같은 규칙).
            Photo menuPhoto = photos.decode(menu.photo());
            String name = menu.name().trim();
            inserts.add(new Object[] {
                UUID.randomUUID(),
                recordId,
                name,
                menu.price(),
                index++,
                menuPhoto.bytes(),
                menuPhoto.mimeType(),
                removedCheckedAt.remove(menuKey(name, menu.price()))
            });
        }
        // 기록일(checked_dt)은 이름·가격이 바뀐 메뉴만 오늘로 바꿉니다(순서·사진만 바뀌면 그대로, checked_dt 칼럼 설명).
        // 새 메뉴는 오늘이고, 사진만 바꾼 메뉴는 빠진 기존 메뉴의 날짜를 이어받습니다(removedCheckedAt).
        // 맛집 상세 대표 메뉴의 "N개월 전 기록"(화면 PlaceMenus)이 이 날짜를 씁니다.
        batch(
                """
                UPDATE restaurant_record_menus
                SET checked_dt = CASE
                        WHEN menu_name IS DISTINCT FROM ?::text OR price_amt IS DISTINCT FROM ?::integer THEN now()
                        ELSE checked_dt
                    END,
                    menu_name = ?, price_amt = ?, sort_no = ?
                WHERE menu_id = ? AND record_id = ?
                """,
                updates);
        batch(
                """
                INSERT INTO restaurant_record_menus(
                    menu_id, record_id, menu_name, price_amt, sort_no, photo_data, photo_mime_type, checked_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?::timestamptz, now()))
                """,
                inserts);
    }

    /** 메뉴 기록일을 이어받을 때 같은 메뉴인지 보는 열쇠(이름 · 가격)입니다. */
    private static String menuKey(String name, Integer price) {
        return name.trim() + "\u0000" + price;
    }

    /** 태그와 분류는 validate가 태그 사전에서 찾아 두었습니다(같은 이름은 한 번만). */
    private void replaceTags(UUID recordId, Map<String, TasteTagGroup> tagGroups) {
        jdbc.update("DELETE FROM restaurant_record_tags WHERE record_id = ?", recordId);
        List<Object[]> rows = new ArrayList<>();
        tagGroups.forEach((tag, group) -> rows.add(new Object[] {recordId, tag, group.name()}));
        batch("INSERT INTO restaurant_record_tags(record_id, tag_name, tag_group) VALUES (?, ?, ?)", rows);
    }

    /** 매장 이용 조건 이름은 validate에서 태그 사전의 매장 이용 태그인지 이미 확인했습니다. */
    private void replaceVisitConditions(UUID recordId, List<String> conditions) {
        jdbc.update("DELETE FROM restaurant_record_visit_conditions WHERE record_id = ?", recordId);
        List<Object[]> rows = new ArrayList<>();
        for (String condition : conditions) rows.add(new Object[] {recordId, condition});
        batch(
                "INSERT INTO restaurant_record_visit_conditions(record_id, condition_name) VALUES (?, ?) ON CONFLICT DO NOTHING",
                rows);
    }

    /**
     * 사진 주소를 다시 보낸 기존 사진은 순서만 바꾸고, data URL은 새 사진으로 저장합니다. 빠진 사진은 지웁니다.
     * 다시 보낸 사진은 이 기록의 사진이어야 합니다.
     */
    private void replacePhotos(UUID recordId, List<String> photoValues) {
        List<UUID> existingPhotoIds = jdbc.query(
                "SELECT photo_id FROM restaurant_record_photos WHERE record_id = ?",
                (rs, row) -> rs.getObject("photo_id", UUID.class),
                recordId);
        List<UUID> keptPhotoIds = photoValues.stream()
                .map(photos::recordPhotoId)
                .filter(Objects::nonNull)
                .toList();
        if (!existingPhotoIds.containsAll(keptPhotoIds)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "다른 맛집의 사진은 수정 기록에 넣을 수 없어요.");
        }
        jdbc.update(
                "DELETE FROM restaurant_record_photos WHERE record_id = ? AND NOT (photo_id = ANY(?::uuid[]))",
                recordId,
                JdbcArrays.uuidParam(keptPhotoIds));
        shiftSortOrder("restaurant_record_photos", recordId);

        List<Object[]> updates = new ArrayList<>();
        List<Object[]> inserts = new ArrayList<>();
        int index = 0;
        for (String value : photoValues) {
            UUID existingPhotoId = photos.recordPhotoId(value);
            if (existingPhotoId != null) {
                updates.add(new Object[] {index++, existingPhotoId, recordId});
                continue;
            }
            Photo photo = photos.decode(value);
            inserts.add(new Object[] {UUID.randomUUID(), recordId, photo.bytes(), photo.mimeType(), index++});
        }
        batch("UPDATE restaurant_record_photos SET sort_no = ? WHERE photo_id = ? AND record_id = ?", updates);
        batch(
                """
                INSERT INTO restaurant_record_photos(photo_id, record_id, photo_data, mime_type, sort_no)
                VALUES (?, ?, ?, ?, ?)
                """,
                inserts);
    }

    /**
     * 남은 메뉴·사진의 순번을 잠시 TEMPORARY_SORT_OFFSET만큼 옮깁니다. 새 순번(0부터)을 매길 때 아직 옮기지 않은 행과
     * (record_id, sort_no) 고유 제약이 겹치지 않게 하려는 것입니다. table은 이 클래스의 고정 이름만 넘깁니다.
     */
    private void shiftSortOrder(String table, UUID recordId) {
        jdbc.update(
                "UPDATE " + table + " SET sort_no = sort_no + ? WHERE record_id = ?", TEMPORARY_SORT_OFFSET, recordId);
    }

    private void batch(String sql, List<Object[]> rows) {
        if (!rows.isEmpty()) jdbc.batchUpdate(sql, rows);
    }

    /**
     * 매장 이용 조건은 커뮤니티 태그 사전의 매장 이용 태그 이름만 받고(서버 AvoidedPlaces와 맛집 상세가 "피하고 싶은 조건"과 이름으로
     * 비교하므로), 하나만 고르는 묶음(pickOneKey, 예: 주차 편리·주차 어려움)에서는 하나만 받습니다. 화면 useRecordTaste도 같은 묶음으로 막습니다.
     * 관리자가 숨긴 태그도 받습니다(이미 고른 기록을 고쳐 저장할 때 막지 않게, 프로필과 같음).
     */
    private void validateVisitConditions(List<String> conditions, Map<String, DirectoryTag> dictionary) {
        if (conditions.isEmpty()) return;
        int max = tasteTags.recordMax(TasteTagGroup.VISIT);
        if (conditions.size() > max) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "매장 이용 정보는 최대 " + max + "개까지 고를 수 있어요.");
        }
        Map<String, String> pickedByKey = new HashMap<>();
        for (String condition : conditions) {
            DirectoryTag tag = dictionary.get(condition);
            if (tag == null || tag.group() != TasteTagGroup.VISIT) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "매장 이용 정보를 확인해 주세요.");
            }
            if (tag.pickOneKey() == null) continue;
            String other = pickedByKey.putIfAbsent(tag.pickOneKey(), tag.name());
            if (other != null && !other.equals(tag.name())) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "'" + other + "'와 '" + tag.name() + "'은 함께 고를 수 없어요.");
            }
        }
    }

    /**
     * 태그마다 분류를 태그 사전에서 찾습니다(화면이 보낸 분류를 믿지 않음: 관리자가 분류를 옮긴 직후에도 맞게 저장되도록). 사전에 없는
     * 태그나 매장 이용 태그(visitConditions로 따로 받음)는 400이고, 분류마다 고를 수 있는 수(record_max)를 넘어도 400입니다.
     */
    private Map<String, TasteTagGroup> tagGroupsOf(List<String> tags, Map<String, DirectoryTag> dictionary) {
        Map<String, TasteTagGroup> tagGroups = new LinkedHashMap<>();
        Map<TasteTagGroup, Integer> counts = new EnumMap<>(TasteTagGroup.class);
        for (String name : tags) {
            DirectoryTag tag = dictionary.get(name);
            if (tag == null || tag.group() == TasteTagGroup.VISIT) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "고를 수 없는 태그가 있어요. 다시 골라 주세요.");
            }
            tagGroups.put(name, tag.group());
            counts.merge(tag.group(), 1, Integer::sum);
        }
        counts.forEach((group, count) -> {
            int max = tasteTags.recordMax(group);
            if (count > max) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "'" + group.label() + "'에서는 최대 " + max + "개까지 고를 수 있어요.");
            }
        });
        return tagGroups;
    }

    /** 앞뒤 공백을 지우고 빈 값과 겹친 이름을 뺀 목록입니다(태그·매장 이용 조건). */
    private static List<String> names(List<String> values) {
        return safe(values).stream()
                .map(String::trim)
                .filter(name -> !name.isEmpty())
                .distinct()
                .toList();
    }

    private static <T> List<T> safe(List<T> values) {
        return values == null ? List.of() : values;
    }
}
