package kr.matdagong.place.profile;

import java.util.UUID;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 조회하는 사람이 프로필 편집에서 고른 "피하고 싶은 조건"(예: 노키즈존)을 여러 맛객이 함께 남긴 장소입니다. 발견 지도·피드·스토리·
 * 맛객 프로필 목록은 이 장소를 서버에서 빼고 보냅니다(2026-12-15, 화면에서 거르면 피드 한 묶음 10개가 8개로 줄어 보이던 것을 고침).
 * 조건은 커뮤니티 모듈에서 바로 읽어(TasterDirectory) 저장하는 즉시 반영됩니다. 장소 SQL의 {@code = ANY(?::uuid[])}에 넣을
 * 문자열 배열로 돌려줍니다(HiddenTasters와 같은 모양).
 *
 * <p>한 사람의 경험만으로 가게가 계속 숨겨지지 않게(숨겨지면 아무도 안 가서 새 기록도 안 쌓임), 공개 기록을 남긴 맛객이
 * {@link #MIN_TASTERS}명 이상이고 그중 3분의 2 이상이 같은 조건을 고른 장소만 뺍니다(2026-12-15 사용자 결정). 한 사람은 한 장소에
 * 기록을 하나만 남기므로(uk_restaurant_records_owner_place) 기록 수가 곧 맛객 수입니다. 기준에 못 미쳐 남은 장소는 맛집 상세가
 * "맛객 N명 중 M명이 골랐어요"로 알려 줍니다. 기준을 바꾸면 화면 안내 문장(models/place.ts AVOID_RULE_TEXT)도 함께 고칩니다.
 *
 * <p>신고로 가려진 맛객의 기록은 보이지 않으므로 세지 않고, 내가 직접 기록한 곳과 하트·다녀온 곳은 조건과 상관없이 남깁니다(내
 * 다이어리·내 지도에 있는데 사라지지 않게). 내 지도(PlaceBrowseService.marked)·상세·최근 본 곳은 거르지 않습니다.
 */
@Component
public class AvoidedPlaces {
    /** 이만큼 이상의 맛객이 공개 기록을 남긴 장소부터 뺄지 따집니다. 그보다 적으면 아직 판단할 만큼 모이지 않은 것으로 봅니다. */
    static final int MIN_TASTERS = 3;

    private final JdbcTemplate jdbc;
    private final TasterDirectory tasters;

    public AvoidedPlaces(@PlaceDatabase JdbcTemplate jdbc, TasterDirectory tasters) {
        this.jdbc = jdbc;
        this.tasters = tasters;
    }

    /**
     * 고른 조건이 없으면 DB를 읽지 않고 빈 배열입니다. hiddenIds는 HiddenTasters.idsExcept(viewerId) 값입니다. viewerId가 null이면
     * (로그인하지 않은 공개 보기) 고른 조건이 있을 수 없으므로 거르지 않습니다. 공개 기록만 담는 규칙은 PlaceViewLoader가 지킵니다.
     */
    public String[] idsFor(UUID viewerId, String[] hiddenIds) {
        if (viewerId == null) return new String[0];
        String[] conditions = tasters.excludedConditions(viewerId).toArray(String[]::new);
        if (conditions.length == 0) return new String[0];
        // picked: 장소·조건마다 그 조건을 고른 맛객 수입니다. 기준을 넘으려면 적어도 2명은 골라야 하므로(3명 중 2명) 그 아래는
        // 먼저 걸러, 맛객 수(total)는 조건이 걸린 장소에서만 셉니다(모든 장소의 기록을 세지 않게).
        // picked * 3 >= total * 2는 "3분의 2 이상"을 정수로 비교한 것입니다.
        return jdbc.queryForList(
                        """
                        WITH picked AS (
                            SELECT r.place_id, COUNT(*) AS picked FROM restaurant_records r
                            JOIN restaurant_record_visit_conditions c ON c.record_id = r.record_id
                            WHERE r.visibility = 'PUBLIC' AND NOT (r.account_id = ANY(?::uuid[]))
                              AND c.condition_name = ANY(?::text[])
                            GROUP BY r.place_id, c.condition_name
                            HAVING COUNT(*) >= 2
                        )
                        SELECT DISTINCT p.place_id::text FROM picked p
                        CROSS JOIN LATERAL (
                            SELECT COUNT(*) AS total FROM restaurant_records t
                            WHERE t.place_id = p.place_id AND t.visibility = 'PUBLIC'
                              AND NOT (t.account_id = ANY(?::uuid[]))
                        ) counted
                        WHERE counted.total >= ? AND p.picked * 3 >= counted.total * 2
                          AND NOT EXISTS (SELECT 1 FROM restaurant_records mine
                                          WHERE mine.place_id = p.place_id AND mine.account_id = ?)
                          AND NOT EXISTS (SELECT 1 FROM user_place_likes l
                                          WHERE l.place_id = p.place_id AND l.account_id = ?)
                          AND NOT EXISTS (SELECT 1 FROM user_place_visits v
                                          WHERE v.place_id = p.place_id AND v.account_id = ?)
                        """,
                        String.class,
                        hiddenIds,
                        conditions,
                        hiddenIds,
                        MIN_TASTERS,
                        viewerId,
                        viewerId,
                        viewerId)
                .toArray(String[]::new);
    }
}
