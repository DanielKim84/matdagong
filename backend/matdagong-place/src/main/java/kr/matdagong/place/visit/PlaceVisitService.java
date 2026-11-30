package kr.matdagong.place.visit;

import java.util.List;
import java.util.UUID;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import kr.matdagong.place.catalog.PlaceModels.PlaceMarkView;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 계정별 다녀온 곳(user_place_visits)을 저장합니다. 빠른 저장(가게 1km 안에서만 저장됨)이나 기록을 남기면 다녀온 곳이 되고,
 * 기록을 지워도 남습니다. 다녀온 곳은 위치 확인 없이 언제든 기록할 수 있습니다(PlaceRecordService가 확인). 빠른 저장으로만
 * 다녀온 곳은 그 빠른 저장을 지우면 함께 빠지고, 내 기록이 없는 곳은 사용자가 직접 뺄 수도 있습니다(forgetVisit).
 */
@Service
public class PlaceVisitService {
    private static final String VISIT_NOT_FOUND = "다녀온 곳을 찾을 수 없어요.";
    private static final String OWN_RECORD_EXISTS = "내 기록이 있는 곳은 기록을 먼저 지워 주세요.";

    /** 다녀온 근거입니다. DB user_place_visits.visit_source 값과 같습니다(ck_user_place_visits_source, 장소 V26). */
    public enum VisitSource {
        QUICK_SAVE,
        RECORD
    }

    private final JdbcTemplate jdbc;

    public PlaceVisitService(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 내 지도의 다녀온 곳 목록입니다. 처음 다녀온 곳이 된 시각의 최신순입니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<PlaceMarkView> visitedPlaces(UUID accountId) {
        return jdbc.query(
                "SELECT place_id, reg_dt FROM user_place_visits WHERE account_id = ? ORDER BY reg_dt DESC",
                PlaceMarkView.ROW_MAPPER,
                accountId);
    }

    /**
     * 사용자가 다녀온 곳에서 뺍니다(근거와 상관없이). 빠른 저장이 남아 있으면 다시 다녀온 곳의 근거가 되므로 같은 가게의
     * 빠른 기록도 함께 지웁니다. 내 기록이 있는 곳은 기록이 다녀온 근거라 빼지 않습니다(409). 별로였던 곳 표시는 그대로
     * 둡니다(그 자체가 방문 근거, PlaceLikeService.requireVisitProof). 이미 빠진 곳이어도 그대로 성공합니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void forgetVisit(UUID accountId, String placeIdValue) {
        UUID placeId = PlaceIdentifiers.uuidOrNull(placeIdValue);
        if (placeId == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, VISIT_NOT_FOUND);
        boolean hasOwnRecord = Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM restaurant_records r WHERE r.account_id = ? AND r.place_id = ?)",
                Boolean.class,
                accountId,
                placeId));
        if (hasOwnRecord) throw new ResponseStatusException(HttpStatus.CONFLICT, OWN_RECORD_EXISTS);
        jdbc.update("DELETE FROM user_place_visits WHERE account_id = ? AND place_id = ?", accountId, placeId);
        // 빠른 기록은 장소 ID가 아니라 제공자 ID로 저장되므로 장소 행에서 제공자 ID를 찾아 지웁니다.
        jdbc.update(
                """
                DELETE FROM place_quick_drafts d
                USING restaurant_places p
                WHERE d.account_id = ? AND p.place_id = ?
                  AND d.provider_code = p.provider_code AND d.provider_place_id = p.provider_place_id
                """,
                accountId,
                placeId);
    }

    /**
     * 다녀온 곳으로 남깁니다. 이미 있으면 기록(RECORD)일 때만 근거를 바꿉니다. 기록이 가장 확실한 근거라, 빠른 저장으로
     * 다녀온 곳이 된 가게도 기록하면 빠른 저장을 지워도 남게 하고, 반대로 빠른 저장이 RECORD를 덮지 않게 합니다.
     * reg_dt는 처음 다녀온 시각으로 그대로 둡니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void markVisited(UUID accountId, UUID placeId, VisitSource source) {
        jdbc.update(
                """
                INSERT INTO user_place_visits (account_id, place_id, visit_source)
                VALUES (?, ?, ?)
                ON CONFLICT (account_id, place_id) DO UPDATE SET visit_source = EXCLUDED.visit_source
                WHERE EXCLUDED.visit_source = 'RECORD'
                """,
                accountId,
                placeId,
                source.name());
    }

    /** 사용자가 빠른 저장을 지우면, 빠른 저장으로만 다녀온 곳이 된 그 가게를 다녀온 곳에서 뺍니다(RECORD는 남김). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void forgetQuickSave(UUID accountId, String providerCode, String providerPlaceId) {
        jdbc.update(
                """
                DELETE FROM user_place_visits v
                USING restaurant_places p
                WHERE v.account_id = ? AND v.visit_source = 'QUICK_SAVE' AND v.place_id = p.place_id
                  AND p.provider_code = ? AND p.provider_place_id = ?
                """,
                accountId,
                PlaceIdentifiers.providerCode(providerCode),
                providerPlaceId);
    }
}
