package kr.matdagong.place.record;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static kr.matdagong.place.record.PlaceRecordModels.*;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.common.module.TasterDirectory.AuthorProfile;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import kr.matdagong.place.catalog.PlaceQueryService;
import kr.matdagong.place.catalog.PlaceUpserts;
import kr.matdagong.place.draft.QuickDraftService;
import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;
import kr.matdagong.place.like.PlaceLikeService;
import kr.matdagong.place.location.NearbyPlaceGuard;
import kr.matdagong.place.trust.TasteTrustService;
import kr.matdagong.place.visit.PlaceVisitService;
import kr.matdagong.place.visit.PlaceVisitService.VisitSource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 장소 고유 정보(restaurant_places)와 맛객별 추천 기록(restaurant_records 및 하위 메뉴·태그·방문 조건·사진)을
 * 나눠 저장합니다. 한 가게에는 맛객마다 기록 하나라, 같은 장소에 내 기록이 이미 있으면 새 기록은 덮어쓰지 않고 409이고(createRecord)
 * 고치기는 따로 받습니다(updateRecord).
 * 하위 내용 저장은 PlaceRecordContentWriter가 같은 트랜잭션 안에서 맡습니다. 새 가게 기록은 기기가 가게 가까이(NearbyPlaceGuard)일 때만
 * 저장하고(이미 다녀온 곳이면 생략), 기록한 가게는 다녀온 곳으로 남깁니다.
 */
@Service
public class PlaceRecordService {
    private static final String NEW_RECORD_TOO_FAR =
            "현재 위치에서 " + NearbyPlaceGuard.MAX_VISIT_DISTANCE_LABEL + " 안에 있는 가게만 기록할 수 있어요.";
    static final String ALREADY_RECORDED = "이미 기록한 가게예요. 내 기록에서 고쳐 주세요.";
    static final String RECORD_NOT_FOUND = "고칠 기록을 찾을 수 없어요. 이미 지워진 기록일 수 있어요.";

    private final JdbcTemplate jdbc;
    private final PlaceQueryService places;
    private final PlaceRecordContentWriter contents;
    private final QuickDraftService drafts;
    private final PlaceLikeService likes;
    private final NearbyPlaceGuard nearby;
    private final PlaceVisitService visits;
    private final TasteTrustService trust;

    public PlaceRecordService(
            @PlaceDatabase JdbcTemplate jdbc,
            PlaceQueryService places,
            PlaceRecordContentWriter contents,
            QuickDraftService drafts,
            PlaceLikeService likes,
            NearbyPlaceGuard nearby,
            PlaceVisitService visits,
            TasteTrustService trust) {
        this.jdbc = jdbc;
        this.places = places;
        this.contents = contents;
        this.drafts = drafts;
        this.likes = likes;
        this.nearby = nearby;
        this.visits = visits;
        this.trust = trust;
    }

    /**
     * 기록을 저장하고 저장된 장소를 반환합니다. 작성자 프로필(커뮤니티 DB)과 가게 정보(카카오 API)는 장소 DB 밖이라 호출하는
     * 쪽이 트랜잭션 밖에서 먼저 확인해 넘깁니다. 내 기록이 있는 장소는 하트·별로였던 곳으로 두지 않으므로 같은 장소의 빠른 기록·하트·별로였던 곳
     * 표시를 함께 지웁니다(하트한 곳을 기록할 때는 화면이 직접 다녀왔는지 먼저 묻습니다).
     * 새 기록은 같은 가게에 내 기록이 이미 있으면 덮어쓰지 않고 409입니다(두 기기에서 동시에 새로 쓴 경우 등, 2026-12-11 사용자
     * 결정). 고치기는 {@link #updateRecord}로만 합니다. 공개로 남기면 처음 공개된 시각을 함께 남깁니다(구독자 알림 기준, SavedRecord).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public SavedRecord createRecord(
            UUID accountId, AuthorProfile author, PlaceInfo placeInfo, CreatePlaceRecordRequest request) {
        return saveRecord(accountId, author, placeInfo, request, false);
    }

    /**
     * 내 기록을 요청 내용으로 고칩니다. 내 기록이 없으면(다른 곳에서 지움) 404입니다. 고친 시각(edited_at, 피드 "수정됨")을 남기고,
     * 나만 보기였던 기록을 이번에 처음 공개하면 처음 공개된 시각도 남깁니다. 나머지는 {@link #createRecord}와 같습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public SavedRecord updateRecord(
            UUID accountId, AuthorProfile author, PlaceInfo placeInfo, CreatePlaceRecordRequest request) {
        return saveRecord(accountId, author, placeInfo, request, true);
    }

    private SavedRecord saveRecord(
            UUID accountId,
            AuthorProfile author,
            PlaceInfo placeInfo,
            CreatePlaceRecordRequest request,
            boolean editing) {
        Map<String, TasteTagGroup> tagGroups = contents.validate(request);
        if (!hasVisited(accountId, request)) {
            nearby.requireNearby(
                    request.deviceLocation(),
                    placeInfo,
                    request.providerCode(),
                    request.providerPlaceId(),
                    NEW_RECORD_TOO_FAR);
        }
        UUID placeId = PlaceUpserts.upsert(
                jdbc, request.providerCode(), request.providerPlaceId(), request.category(), placeInfo);
        UUID recordId = editing
                ? updateRecordRow(placeId, accountId, author, request)
                : insertRecordRow(placeId, accountId, author, request);
        contents.replaceContents(recordId, request, tagGroups);
        drafts.deleteDraft(accountId, request.providerCode(), request.providerPlaceId());
        likes.removeLike(accountId, placeId);
        likes.removeDislike(accountId, placeId);
        visits.markVisited(accountId, placeId, VisitSource.RECORD);
        // 기록(인정)과 고른 태그·매장 이용 조건이 바뀌었으므로 이 맛집의 신뢰 재료를 다시 셉니다.
        trust.refresh(accountId, placeId);
        boolean isFirstPublished = markFirstPublished(recordId);
        markPhotosShown(new UUID[] {recordId});
        PlaceView place = places.findById(placeId, accountId).orElseThrow();
        return new SavedRecord(place, new RecordEvent(recordId, place.id(), place.name()), isFirstPublished);
    }

    /**
     * 공개 기록이 아직 공개된 적 없으면 지금을 처음 공개된 시각으로 남기고 true입니다. 구독자 새 기록 알림은 기록마다 이때 한 번만
     * 보냅니다(RecordNotifier.recordPublished). 나만 보기로 바꿔도 이 시각은 비우지 않습니다.
     */
    private boolean markFirstPublished(UUID recordId) {
        return jdbc.update(
                        """
                        UPDATE restaurant_records SET first_published_at = now()
                        WHERE record_id = ? AND visibility = 'PUBLIC' AND first_published_at IS NULL
                        """,
                        recordId)
                > 0;
    }

    /**
     * 위치를 다시 확인하지 않아도 되는, 이미 다녀온 곳인지 봅니다. 빠른 저장(저장할 때 위치를 확인함)과 기록은 늘 다녀온 곳을
     * 함께 남기고 기록을 지워도 남으므로, 빠른 저장에서 이어 쓰기·내 기록 수정·지운 기록 다시 남기기가 모두 여기에 듭니다.
     * 이 가게(제공자 ID)의 것만 셉니다. 다른 장소의 근거로 엉뚱한 가게를 등록하지 못하게 하려는 것입니다. 별로였던 곳은
     * 근거로 세지 않습니다.
     */
    private boolean hasVisited(UUID accountId, CreatePlaceRecordRequest request) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                """
                SELECT EXISTS (
                    SELECT 1 FROM restaurant_places p
                    JOIN user_place_visits v ON v.place_id = p.place_id AND v.account_id = ?
                    WHERE p.provider_code = ? AND p.provider_place_id = ?
                )
                """,
                Boolean.class,
                accountId,
                PlaceIdentifiers.providerCode(request.providerCode()),
                request.providerPlaceId()));
    }

    /**
     * 공개된 적 있는 기록의 사진·메뉴 사진 가운데 아직 적지 않은 줄에 "보이기 시작한 시각"을 적습니다(사진 올린 시각과 기록이 처음 공개된
     * 시각 중 늦은 쪽). 관리자 "새 사진"이 이 칸의 색인으로 찾습니다(PlacePhotoModeration, V1_9). 사진을 새로 넣는 곳(저장)과 기록을
     * 처음 공개하는 곳(저장 · 공개 범위 바꾸기) 뒤에 꼭 부릅니다.
     */
    private void markPhotosShown(UUID[] recordIds) {
        jdbc.update(
                """
                UPDATE restaurant_record_photos p SET shown_at = GREATEST(p.reg_dt, r.first_published_at)
                FROM restaurant_records r
                WHERE r.record_id = p.record_id AND p.record_id = ANY(?::uuid[])
                  AND p.shown_at IS NULL AND r.first_published_at IS NOT NULL
                """,
                (Object) recordIds);
        jdbc.update(
                """
                UPDATE restaurant_record_menus m SET photo_shown_at = GREATEST(m.photo_reg_dt, r.first_published_at)
                FROM restaurant_records r
                WHERE r.record_id = m.record_id AND m.record_id = ANY(?::uuid[])
                  AND m.photo_shown_at IS NULL AND r.first_published_at IS NOT NULL
                """,
                (Object) recordIds);
    }

    /**
     * 내 기록 여러 곳의 공개 범위를 한 번에 바꿉니다. 내 기록이 없는 장소는 건너뜁니다. 공개로 바꾸면서 처음 공개된 기록은
     * 처음 공개된 시각을 남기고 돌려줍니다(구독자 알림, 기록마다 한 번). 공개 범위만 바꾼 것은 "수정됨"(edited_at)에 넣지 않습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public VisibilityChange changeVisibility(UUID accountId, List<String> placeIds, RecordVisibility visibility) {
        UUID[] ids = placeIds.stream()
                .map(PlaceIdentifiers::uuidOrNull)
                .filter(Objects::nonNull)
                .distinct()
                .toArray(UUID[]::new);
        if (ids.length == 0) return new VisibilityChange(0, List.of());
        int changed = jdbc.update(
                """
                UPDATE restaurant_records SET visibility = ?, upd_dt = now()
                WHERE place_id = ANY(?::uuid[]) AND account_id = ?
                """,
                visibility.name(),
                ids,
                accountId);
        List<RecordEvent> firstPublished = jdbc.query(
                """
                UPDATE restaurant_records r SET first_published_at = now()
                FROM restaurant_places p
                WHERE p.place_id = r.place_id AND r.place_id = ANY(?::uuid[]) AND r.account_id = ?
                  AND r.visibility = 'PUBLIC' AND r.first_published_at IS NULL
                RETURNING r.record_id, r.place_id, p.place_name
                """,
                (rs, row) -> new RecordEvent(
                        rs.getObject("record_id", UUID.class),
                        rs.getObject("place_id", UUID.class).toString(),
                        rs.getString("place_name")),
                ids,
                accountId);
        markPhotosShown(firstPublished.stream().map(RecordEvent::recordId).toArray(UUID[]::new));
        return new VisibilityChange(changed, firstPublished);
    }

    /**
     * 이 장소의 내 기록을 지웁니다. 메뉴·태그·방문 조건·사진은 ON DELETE CASCADE로 함께 지워지고,
     * 다른 맛객도 함께 쓰는 가게 행(restaurant_places), 하트, 다녀온 곳은 그대로 둡니다. 지운 기록이 없으면 false입니다. 지웠으면
     * 이 맛집의 신뢰 재료를 다시 셉니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public boolean deleteRecord(UUID accountId, String placeId) {
        UUID id = PlaceIdentifiers.uuidOrNull(placeId);
        if (id == null) return false;
        if (jdbc.update("DELETE FROM restaurant_records WHERE place_id = ? AND account_id = ?", id, accountId) == 0) {
            return false;
        }
        trust.refresh(accountId, id);
        return true;
    }

    /**
     * 새 기록 행을 만듭니다. 같은 가게에 내 기록이 이미 있으면 409입니다(화면은 장소 고르기에서 미리 막음, recordValidation).
     * 작성자 이름은 기록 시점의 커뮤니티 프로필 값으로 함께 저장합니다. 캐릭터·사진은 화면이 커뮤니티 프로필에서 채웁니다.
     */
    private UUID insertRecordRow(UUID placeId, UUID accountId, AuthorProfile author, CreatePlaceRecordRequest request) {
        List<UUID> inserted = jdbc.queryForList(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (account_id, place_id) DO NOTHING
                RETURNING record_id
                """,
                UUID.class,
                UUID.randomUUID(),
                placeId,
                accountId,
                author.nickname().trim(),
                request.reason().trim(),
                request.visibility().name());
        if (inserted.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, ALREADY_RECORDED);
        }
        return inserted.getFirst();
    }

    /** 내 기록 행을 고칩니다. 내 기록이 없으면 404입니다. */
    private UUID updateRecordRow(UUID placeId, UUID accountId, AuthorProfile author, CreatePlaceRecordRequest request) {
        List<UUID> updated = jdbc.queryForList(
                """
                UPDATE restaurant_records
                SET author_name = ?, reason = ?, visibility = ?, upd_dt = now(), edited_at = now()
                WHERE place_id = ? AND account_id = ?
                RETURNING record_id
                """,
                UUID.class,
                author.nickname().trim(),
                request.reason().trim(),
                request.visibility().name(),
                placeId,
                accountId);
        if (updated.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, RECORD_NOT_FOUND);
        }
        return updated.getFirst();
    }
}
