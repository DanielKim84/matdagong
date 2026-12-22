package kr.matdagong.place.draft;

import static kr.matdagong.place.draft.QuickDraftModels.*;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import kr.matdagong.place.catalog.PlaceUpserts;
import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;
import kr.matdagong.place.location.NearbyPlaceGuard;
import kr.matdagong.place.visit.PlaceVisitService;
import kr.matdagong.place.visit.PlaceVisitService.VisitSource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 맛집 기록을 나중에 쓰려고 담아 둔 장소(빠른 기록)를 계정별로 저장·조회합니다. 빠른 저장은 가게 1km 안에서만 되고,
 * 저장한 가게는 다녀온 곳(PlaceVisitService)이 됩니다. 빠른 저장한 가게는 위치 확인 없이 기록할 수 있습니다
 * (PlaceRecordService가 확인).
 */
@Service
public class QuickDraftService {
    static final String ALREADY_RECORDED = "이미 내가 기록한 맛집이에요. 고치려면 내 기록에서 열어 주세요.";
    static final String ALREADY_SAVED = "빠른 저장 목록에 이미 있어요. 기록하기에서 이어서 쓸 수 있어요.";
    /**
     * 목록 조회가 읽는 칼럼입니다. place_id는 저장할 때 함께 만든 맛다공 장소의 ID로, 화면이 빠른 기록을 "별로였어요"로
     * 바꿀 때 씁니다.
     */
    private static final String DRAFT_COLUMNS =
            """
            provider_code, provider_place_id, place_name, category, address, latitude, longitude,
            provider_phone, provider_url, road_address, lot_address, reg_dt,
            (SELECT p.place_id FROM restaurant_places p
             WHERE p.provider_code = place_quick_drafts.provider_code
               AND p.provider_place_id = place_quick_drafts.provider_place_id) AS place_id""";

    private static final RowMapper<QuickPlaceDraftView> DRAFT_MAPPER = (rs, row) -> new QuickPlaceDraftView(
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
            rs.getObject("reg_dt", OffsetDateTime.class),
            rs.getString("place_id"));

    private static final String TOO_FAR = "현재 위치 " + NearbyPlaceGuard.MAX_VISIT_DISTANCE_LABEL + " 안의 장소만 저장할 수 있어요.";
    /** restaurant_places.category 칸 길이입니다. 빠른 저장의 분류(최대 200자)를 장소 행에 넣을 때 자릅니다. */
    private static final int PLACE_CATEGORY_LENGTH = 120;

    private final JdbcTemplate jdbc;
    private final NearbyPlaceGuard nearby;
    private final PlaceVisitService visits;

    public QuickDraftService(@PlaceDatabase JdbcTemplate jdbc, NearbyPlaceGuard nearby, PlaceVisitService visits) {
        this.jdbc = jdbc;
        this.nearby = nearby;
        this.visits = visits;
    }

    /**
     * 그 장소들의 내 빠른 저장입니다(장소 ID → 빠른 저장). 빠른 저장은 따로 목록으로 보내지 않고 내 장소 목록의 다녀온 곳 줄에 붙입니다
     * (MyPlaceService, 2026-12-22 점검 7번). 빠른 저장은 늘 장소 행과 다녀온 곳을 함께 남기므로(saveDraft) 다녀온 곳 목록에 빠지는 빠른
     * 저장은 없습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Map<String, QuickPlaceDraftView> draftsOf(UUID accountId, Collection<UUID> placeIds) {
        if (placeIds.isEmpty()) return Map.of();
        Map<String, QuickPlaceDraftView> drafts = new HashMap<>();
        jdbc.query(
                "SELECT " + DRAFT_COLUMNS + " FROM place_quick_drafts WHERE account_id = ?"
                        + " AND (provider_code, provider_place_id) IN (SELECT p.provider_code, p.provider_place_id"
                        + " FROM restaurant_places p WHERE p.place_id = ANY(?::uuid[]))",
                (RowCallbackHandler) rs -> {
                    QuickPlaceDraftView draft = DRAFT_MAPPER.mapRow(rs, 0);
                    if (draft.placeId() != null) drafts.put(draft.placeId(), draft);
                },
                accountId,
                JdbcArrays.uuidParam(placeIds));
        return drafts;
    }

    /**
     * 같은 장소를 다시 임시 저장하면 한 행을 갱신해 중복 목록을 방지합니다. 빠른 저장은 그 가게에 들른 근거가 되므로 기기
     * 위치가 가게 1km 안일 때만 저장하고, 가게 정보는 호출하는 쪽이 카카오로 확인한 값(place)을 씁니다.
     * 저장한 가게는 맛다공 장소로도 저장해 다녀온 곳으로 남깁니다(기록이 없으면 저장한 사람의 지도에만 보임). 돌려준 장소 ID로 화면이
     * 다녀온 곳 표시와 기록할 곳 한 줄만 고칩니다(목록 전체를 다시 받지 않음).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public QuickDraftSaved saveDraft(UUID accountId, PlaceInfo place, QuickPlaceDraftRequest request) {
        String provider = PlaceIdentifiers.providerCode(request.providerCode());
        // 겹치는지는 저장할 때 한 번만 봅니다(화면이 미리 묻는 확인 요청은 2026-12-11에 뺌). 409 문구를 화면이 그대로 보여 줍니다.
        Duplicate duplicate = duplicateState(accountId, provider, request.providerPlaceId());
        if (duplicate.alreadyRecorded()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, ALREADY_RECORDED);
        }
        if (duplicate.alreadySaved()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, ALREADY_SAVED);
        }
        nearby.requireNearby(request.deviceLocation(), place, provider, request.providerPlaceId(), TOO_FAR);
        UUID placeId = PlaceUpserts.upsert(
                jdbc, provider, request.providerPlaceId(), placeCategory(request.category()), place);
        visits.markVisited(accountId, placeId, VisitSource.QUICK_SAVE);
        // 위 확인과 동시에 들어온 같은 요청은 ON CONFLICT로 한 행만 남깁니다.
        jdbc.update(
                """
                INSERT INTO place_quick_drafts (account_id, provider_code, provider_place_id, place_name, category,
                    address, latitude, longitude, provider_phone, provider_url, road_address, lot_address)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (account_id, provider_code, provider_place_id) DO UPDATE SET
                    place_name = EXCLUDED.place_name, category = EXCLUDED.category, address = EXCLUDED.address,
                    latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,
                    provider_phone = EXCLUDED.provider_phone, provider_url = EXCLUDED.provider_url,
                    road_address = EXCLUDED.road_address, lot_address = EXCLUDED.lot_address, reg_dt = now()
                """,
                accountId,
                provider,
                request.providerPlaceId(),
                place.placeName(),
                request.category(),
                place.address(),
                place.latitude(),
                place.longitude(),
                place.phone(),
                place.url(),
                place.roadAddress(),
                place.lotAddress());
        return new QuickDraftSaved(placeId.toString());
    }

    /** 사용자가 빠른 기록을 지웁니다. 빠른 저장으로만 다녀온 곳이 된 가게는 다녀온 곳에서도 뺍니다(기록한 적이 있으면 남김). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void discardDraft(UUID accountId, String providerCode, String providerPlaceId) {
        deleteDraft(accountId, providerCode, providerPlaceId);
        visits.forgetQuickSave(accountId, providerCode, providerPlaceId);
    }

    /** 같은 장소로 맛집 기록을 저장하면 빠른 기록에서 뺍니다(다녀온 곳은 기록이 이어받음). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void deleteDraft(UUID accountId, String providerCode, String providerPlaceId) {
        jdbc.update(
                "DELETE FROM place_quick_drafts WHERE account_id = ? AND provider_code = ? AND provider_place_id = ?",
                accountId,
                PlaceIdentifiers.providerCode(providerCode),
                providerPlaceId);
    }

    /**
     * 내가 이미 기록한 장소인지, 빠른 기록에 담았는지 한 번에 봅니다.
     * 다른 맛객이 공개 기록한 가게도 빠른 저장할 수 있어야 그 가게에 들른 근거(다녀온 곳)가 남아 나중에 위치 확인 없이
     * 기록하거나 '별로였어요'를 고를 수 있으므로, 이미 등록된 곳으로 보는 것은 내 기록뿐입니다.
     */
    private Duplicate duplicateState(UUID accountId, String provider, String providerPlaceId) {
        return jdbc.queryForObject(
                """
                SELECT EXISTS (
                           SELECT 1 FROM restaurant_places p JOIN restaurant_records r ON r.place_id = p.place_id
                           WHERE p.provider_code = ? AND p.provider_place_id = ? AND r.account_id = ?
                       ) AS already_recorded,
                       EXISTS (
                           SELECT 1 FROM place_quick_drafts
                           WHERE account_id = ? AND provider_code = ? AND provider_place_id = ?
                       ) AS already_saved
                """,
                (rs, row) -> new Duplicate(rs.getBoolean("already_recorded"), rs.getBoolean("already_saved")),
                provider,
                providerPlaceId,
                accountId,
                accountId,
                provider,
                providerPlaceId);
    }

    private record Duplicate(boolean alreadyRecorded, boolean alreadySaved) {}

    /** 분류는 카카오가 준 글자 그대로 넣습니다. 장소 행 칸(120자)에 맞게 자르고, 없으면 빈 글자입니다(칸이 NOT NULL). */
    private static String placeCategory(String draftCategory) {
        if (draftCategory == null) return "";
        return draftCategory.substring(0, Math.min(draftCategory.length(), PLACE_CATEGORY_LENGTH));
    }
}
