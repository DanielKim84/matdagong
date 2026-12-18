package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.media.PlaceMediaUrls;
import kr.matdagong.place.profile.HiddenTasters;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * DB에 저장된 장소와 맛객별 기록을 화면 응답으로 조립합니다.
 * DB가 멀리 있어 쿼리를 오가는 횟수가 응답 시간을 좌우하므로, 장소(기록 수 포함) 한 번, 기록(메뉴·태그·방문 조건·사진
 * 포함) 한 번, 모두 두 번만 조회합니다. 사진 바이트는 읽지 않고 고정 주소(PlaceMediaUrls)만 응답에 담습니다.
 * 사진 주소는 열면 누구에게나 사진을 돌려주므로, 누가 어떤 사진을 볼 수 있는지는 여기서 어떤 기록을 담느냐로 정합니다.
 * 신고가 쌓여 가려진 맛객의 기록은 본인에게만 보입니다.
 */
@Component
public class PlaceViewLoader {
    /**
     * 응답에 포함할 기록 범위입니다. 비공개 기록은 조회하는 사람 본인의 것만 포함합니다. 조회하는 사람이 없는 공개 보기(viewerId가
     * null, 로그인하지 않은 사람이 공유 링크로 연 화면)는 PUBLIC_ONLY만 씁니다.
     */
    public enum RecordScope {
        PUBLIC_ONLY,
        PUBLIC_AND_OWN,
        OWN_ONLY
    }

    /**
     * 맛집 상세(loadDetail)가 대표 메뉴·취향 태그까지 다 담아 보내는 기록 수입니다. 기록은 수와 상관없이 모두 보내 누구의 기록도 빠지지
     * 않게 하고(먼저 기록한 맛객이 밀려나지 않게, 2026-12-18 사용자 결정), 이 수를 넘는 기록만 메뉴·태그를 빼고(partial) 보냅니다.
     * 내 기록을 먼저, 그다음 최근 기록부터 다 담습니다. 상세의 기록 순서(내 기록 → 구독 중 → 신뢰·취향 %, 화면
     * screens/place/placeRecords)는 커뮤니티 모듈 값과 화면 비교로 정해져 서버가 같은 순서로 고를 수 없으므로, 화면이 메뉴·태그가
     * 빠진 맛객을 고르면 loadRecord(GET /places/{id}/records/{tasterId})로 그 기록만 다시 받습니다. 사진 주소와 매장 이용 정보는
     * "맛집 사진"·피하고 싶은 조건 수가 모든 기록을 보므로 늘 담습니다(사진은 주소만, 실제 사진은 화면에 보일 때 받음).
     */
    static final int DETAIL_FULL_RECORDS = 20;

    private final JdbcTemplate jdbc;
    private final HiddenTasters hiddenTasters;

    public PlaceViewLoader(@PlaceDatabase JdbcTemplate jdbc, HiddenTasters hiddenTasters) {
        this.jdbc = jdbc;
        this.hiddenTasters = hiddenTasters;
    }

    /** 요청한 순서를 유지해 장소 목록을 반환하며, 없는 장소 ID는 결과에서 빠집니다. */
    public List<PlaceView> load(List<UUID> placeIds, UUID viewerId, RecordScope scope) {
        return placeIds.isEmpty() ? List.of() : load(placeIds, viewerId, scope, hiddenTasters.idsExcept(viewerId));
    }

    /** 가려진 맛객 ID(HiddenTasters.idsExcept)를 이미 읽은 호출자가 커뮤니티 모듈을 한 번 더 부르지 않도록 넘겨받습니다. */
    public List<PlaceView> load(List<UUID> placeIds, UUID viewerId, RecordScope scope, String[] hiddenIds) {
        return load(placeIds, viewerId, scope, hiddenIds, null);
    }

    /**
     * 맛집 상세에 쓸 장소 하나입니다. 목록용 load와 같이 모든 기록을 담지만, DETAIL_FULL_RECORDS개(내 기록 먼저, 그다음 최근 기록)를
     * 넘는 기록은 대표 메뉴·취향 태그를 빼고(partial) 담습니다. 없는 장소면 비어 있습니다.
     */
    public Optional<PlaceView> loadDetail(UUID placeId, UUID viewerId, RecordScope scope) {
        return load(List.of(placeId), viewerId, scope, hiddenTasters.idsExcept(viewerId), DETAIL_FULL_RECORDS).stream()
                .findFirst();
    }

    /**
     * 맛집 상세에서 메뉴·태그를 빼고 보낸(partial) 맛객 한 명의 기록을 다 담아 돌려줍니다. 상세와 같은 범위만 보이므로 다른 사람의 나만
     * 보기 기록이나 신고로 가려진 맛객의 기록은 비어 있습니다.
     */
    public Optional<TasterRecordView> loadRecord(UUID placeId, UUID tasterId, UUID viewerId, RecordScope scope) {
        if (viewerId == null && scope != RecordScope.PUBLIC_ONLY) {
            throw new IllegalArgumentException("조회하는 사람이 없으면 공개 기록만 담을 수 있습니다.");
        }
        String[] placeIds = JdbcArrays.uuidParam(List.of(placeId));
        return loadRecords(placeIds, viewerId, scope, hiddenTasters.idsExcept(viewerId), null, tasterId)
                .getOrDefault(placeId, List.of())
                .stream()
                .findFirst();
    }

    /** fullRecords가 null이면 장소마다 모든 기록을 다 담고, 있으면 (장소 하나일 때만 부름) 그 수를 넘는 기록은 partial로 담습니다. */
    private List<PlaceView> load(
            List<UUID> placeIds, UUID viewerId, RecordScope scope, String[] hiddenIds, Integer fullRecords) {
        if (viewerId == null && scope != RecordScope.PUBLIC_ONLY) {
            // 본인 기록을 담는 범위에 조회자가 없으면 "r.account_id = NULL"로 조용히 비게 되므로, 잘못 부른 것으로 막습니다.
            throw new IllegalArgumentException("조회하는 사람이 없으면 공개 기록만 담을 수 있습니다.");
        }
        if (placeIds.isEmpty()) return List.of();
        String[] placeIdArray = JdbcArrays.uuidParam(placeIds);

        Map<UUID, PlaceRow> places = new HashMap<>();
        jdbc.query(
                """
                SELECT p.place_id, p.provider_code, p.provider_place_id, p.place_name, p.category, p.address,
                       p.latitude, p.longitude, p.provider_phone, p.provider_url, p.road_address, p.lot_address, p.closed_at,
                       (SELECT count(*) FROM restaurant_records r
                        WHERE r.place_id = p.place_id AND %s AND NOT (r.account_id = ANY(?::uuid[]))) AS record_count
                FROM restaurant_places p WHERE p.place_id = ANY(?::uuid[])
                """
                        .formatted(countFilter(scope)),
                rs -> {
                    UUID placeId = rs.getObject("place_id", UUID.class);
                    places.put(
                            placeId,
                            new PlaceRow(
                                    placeId,
                                    rs.getString("provider_code"),
                                    rs.getString("provider_place_id"),
                                    rs.getString("place_name"),
                                    rs.getString("category"),
                                    rs.getString("address"),
                                    rs.getDouble("latitude"),
                                    rs.getDouble("longitude"),
                                    rs.getString("provider_phone"),
                                    rs.getString("provider_url"),
                                    rs.getString("road_address"),
                                    rs.getString("lot_address"),
                                    rs.getObject("closed_at") != null,
                                    rs.getInt("record_count")));
                },
                placeArgs(placeIdArray, viewerId, scope, hiddenIds));

        Map<UUID, List<TasterRecordView>> authorsByPlace =
                loadRecords(placeIdArray, viewerId, scope, hiddenIds, fullRecords, null);
        List<PlaceView> result = new ArrayList<>();
        for (UUID placeId : placeIds) {
            PlaceRow place = places.get(placeId);
            if (place == null) continue;
            List<TasterRecordView> authors = authorsByPlace.getOrDefault(placeId, List.of());
            result.add(new PlaceView(
                    place.placeId().toString(),
                    place.name(),
                    place.category(),
                    place.address(),
                    place.latitude(),
                    place.longitude(),
                    place.recordCount(),
                    authors,
                    place.providerCode(),
                    place.providerPlaceId(),
                    place.phone(),
                    place.url(),
                    place.roadAddress(),
                    place.lotAddress(),
                    place.closed()));
        }
        return result;
    }

    /**
     * 기록과 하위 데이터(메뉴·태그·방문 조건·사진)를 기록마다 배열로 모아 한 번에 읽습니다. 각 하위 표는 record_id로
     * 시작하는 색인이 있어 기록별 LATERAL 조회가 색인으로 끝납니다. 장소마다 최신 기록부터 담습니다(화면은 첫 기록을 대표로 씀).
     * fullRecords가 있으면 그 수(내 기록 먼저, 그다음 최근 기록)를 넘는 기록은 메뉴·태그를 읽지 않습니다(is_full이 거짓이면 LATERAL
     * 안 조건이 바로 거짓이라 색인도 보지 않음). onlyTasterId가 있으면 그 맛객의 기록 하나만 읽습니다(loadRecord).
     */
    private Map<UUID, List<TasterRecordView>> loadRecords(
            String[] placeIds,
            UUID viewerId,
            RecordScope scope,
            String[] hiddenIds,
            Integer fullRecords,
            UUID onlyTasterId) {
        Map<UUID, List<TasterRecordView>> authorsByPlace = new LinkedHashMap<>();
        // 자리표시자는 SQL에 나오는 순서대로: [is_full 순위의 조회자 ID, 수] → 기록 필터 → [맛객 하나].
        List<Object> args = new ArrayList<>();
        String isFull = "true";
        if (fullRecords != null) {
            // 내 기록이 담기는 범위면 내 기록을 맨 앞에 세워 늘 다 담습니다(내 기록 관리 메뉴가 메뉴·태그를 씀).
            boolean withOwn = scope != RecordScope.PUBLIC_ONLY;
            isFull = "row_number() OVER (ORDER BY %sr.reg_dt DESC, r.record_id DESC) <= ?"
                    .formatted(withOwn ? "(r.account_id = ?) DESC, " : "");
            if (withOwn) args.add(viewerId);
            args.add(fullRecords);
        }
        args.addAll(Arrays.asList(recordArgs(placeIds, viewerId, scope, hiddenIds)));
        String onlyTaster = "";
        if (onlyTasterId != null) {
            onlyTaster = " AND r.account_id = ?";
            args.add(onlyTasterId);
        }
        jdbc.query(
                """
                SELECT r.place_id, r.account_id, r.author_name, r.reason, r.visibility, r.reg_dt, r.edited_at, r.is_full,
                       menus.menu_ids, menus.menu_names, menus.prices, menus.checked_ats,
                       tags.tag_names, tags.tag_groups, conditions.condition_names, photos.photo_ids
                FROM (
                    SELECT r.*, %s AS is_full FROM restaurant_records r
                    WHERE r.place_id = ANY(?::uuid[]) AND %s AND NOT (r.account_id = ANY(?::uuid[]))%s
                ) r
                LEFT JOIN LATERAL (
                    SELECT array_agg(m.menu_id ORDER BY m.sort_no) AS menu_ids,
                           array_agg(m.menu_name ORDER BY m.sort_no) AS menu_names,
                           array_agg(m.price_amt ORDER BY m.sort_no) AS prices,
                           array_agg(to_char(m.checked_dt AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                                     ORDER BY m.sort_no) AS checked_ats
                    FROM restaurant_record_menus m WHERE r.is_full AND m.record_id = r.record_id
                ) menus ON true
                LEFT JOIN LATERAL (
                    SELECT array_agg(t.tag_name ORDER BY t.tag_name) AS tag_names,
                           array_agg(t.tag_group ORDER BY t.tag_name) AS tag_groups
                    FROM restaurant_record_tags t WHERE r.is_full AND t.record_id = r.record_id
                ) tags ON true
                LEFT JOIN LATERAL (
                    SELECT array_agg(c.condition_name ORDER BY c.condition_name) AS condition_names
                    FROM restaurant_record_visit_conditions c WHERE c.record_id = r.record_id
                ) conditions ON true
                LEFT JOIN LATERAL (
                    SELECT array_agg(ph.photo_id ORDER BY ph.sort_no) AS photo_ids
                    FROM restaurant_record_photos ph WHERE ph.record_id = r.record_id
                ) photos ON true
                ORDER BY r.reg_dt DESC
                """
                        .formatted(isFull, recordFilter(scope), onlyTaster),
                rs -> {
                    UUID placeId = rs.getObject("place_id", UUID.class);
                    authorsByPlace
                            .computeIfAbsent(placeId, key -> new ArrayList<>())
                            .add(recordView(rs));
                },
                args.toArray());
        return authorsByPlace;
    }

    private TasterRecordView recordView(ResultSet rs) throws SQLException {
        List<UUID> menuIds = JdbcArrays.uuids(rs, "menu_ids");
        List<String> menuNames = JdbcArrays.strings(rs, "menu_names");
        List<Integer> prices = JdbcArrays.integers(rs, "prices");
        // checked_dt는 SQL에서 UTC ISO 글자로 바꿔 받습니다(timestamptz[]는 JDBC가 시간대 없이 돌려줘서).
        List<String> checkedAts = JdbcArrays.strings(rs, "checked_ats");
        List<MenuView> menus = new ArrayList<>();
        for (int index = 0; index < menuIds.size(); index++) {
            // 메뉴는 늘 사진이 있습니다(restaurant_record_menus.photo_data NOT NULL).
            String photo = PlaceMediaUrls.menuPhoto(menuIds.get(index));
            menus.add(new MenuView(menuNames.get(index), prices.get(index), photo, checkedAts.get(index)));
        }

        List<String> tags = JdbcArrays.strings(rs, "tag_names");
        List<String> tagGroupNames = JdbcArrays.strings(rs, "tag_groups");
        Map<String, String> tagGroups = new LinkedHashMap<>();
        for (int index = 0; index < tags.size(); index++) {
            tagGroups.put(tags.get(index), tagGroupNames.get(index));
        }

        List<String> photos = new ArrayList<>();
        for (UUID photoId : JdbcArrays.uuids(rs, "photo_ids")) {
            photos.add(PlaceMediaUrls.recordPhoto(photoId));
        }

        return new TasterRecordView(
                rs.getObject("account_id", UUID.class).toString(),
                rs.getString("author_name"),
                rs.getString("reason"),
                menus,
                tags,
                tagGroups,
                JdbcArrays.strings(rs, "condition_names"),
                photos,
                RecordVisibility.valueOf(rs.getString("visibility")),
                rs.getObject("reg_dt", OffsetDateTime.class).toString(),
                Optional.ofNullable(rs.getObject("edited_at", OffsetDateTime.class))
                        .map(OffsetDateTime::toString)
                        .orElse(null),
                !rs.getBoolean("is_full"));
    }

    private static String recordFilter(RecordScope scope) {
        return switch (scope) {
            case PUBLIC_ONLY -> "r.visibility = 'PUBLIC'";
            case PUBLIC_AND_OWN -> "(r.visibility = 'PUBLIC' OR r.account_id = ?)";
            case OWN_ONLY -> "r.account_id = ?";
        };
    }

    /**
     * 장소별 기록 수는 공개 기록만, 또는 공개 기록과 본인 기록을 셉니다.
     * 내 기록함(OWN_ONLY)에서도 다른 맛객의 공개 기록 수까지 보여주므로 기록 필터와 다릅니다.
     */
    private static String countFilter(RecordScope scope) {
        return scope == RecordScope.PUBLIC_ONLY
                ? "r.visibility = 'PUBLIC'"
                : "(r.visibility = 'PUBLIC' OR r.account_id = ?)";
    }

    /** 장소 쿼리 자리표시자: [기록 수 필터의 조회자 ID], 가려진 맛객 ID, 장소 ID. PUBLIC_ONLY만 조회자 ID가 없습니다. */
    private static Object[] placeArgs(String[] placeIds, UUID viewerId, RecordScope scope, String[] hiddenIds) {
        return scope == RecordScope.PUBLIC_ONLY
                ? new Object[] {hiddenIds, placeIds}
                : new Object[] {viewerId, hiddenIds, placeIds};
    }

    /** 기록 쿼리 자리표시자: 장소 ID, [기록 필터의 조회자 ID], 가려진 맛객 ID. PUBLIC_ONLY만 조회자 ID가 없습니다. */
    private static Object[] recordArgs(String[] placeIds, UUID viewerId, RecordScope scope, String[] hiddenIds) {
        return scope == RecordScope.PUBLIC_ONLY
                ? new Object[] {placeIds, hiddenIds}
                : new Object[] {placeIds, viewerId, hiddenIds};
    }

    private record PlaceRow(
            UUID placeId,
            String providerCode,
            String providerPlaceId,
            String name,
            String category,
            String address,
            double latitude,
            double longitude,
            String phone,
            String url,
            String roadAddress,
            String lotAddress,
            boolean closed,
            int recordCount) {}
}
