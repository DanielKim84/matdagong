package kr.matdagong.place.profile;

import java.util.UUID;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.setting.OperationSetting;
import org.springframework.stereotype.Component;

/**
 * 조회하는 사람이 프로필 편집에서 고른 "피하고 싶은 조건"(예: 노키즈존)을 여러 맛객이 함께 남긴 장소입니다. 발견 지도·피드·스토리·
 * 맛객 프로필 목록은 이 장소를 서버에서 빼고 보냅니다(2026-12-15, 화면에서 거르면 피드 한 묶음 10개가 8개로 줄어 보이던 것을 고침).
 * 조건은 커뮤니티 모듈에서 바로 읽어(TasterDirectory) 저장하는 즉시 반영됩니다. 장소 SQL 안에 넣을 조건으로 돌려줍니다({@link #condition}).
 *
 * <p>한 사람의 경험만으로 가게가 계속 숨겨지지 않게(숨겨지면 아무도 안 가서 새 기록도 안 쌓임), 공개 기록을 남긴 맛객이
 * 기준 인원(AVOID_MIN_TASTERS, 처음 3명) 이상이고 그중 기준 비율(AVOID_SHARE_NUMERATOR / AVOID_SHARE_DENOMINATOR, 처음 3분의 2) 이상이
 * 같은 조건을 고른 장소만 뺍니다(2026-12-15 사용자 결정, 2026-12-17부터 관리자 "운영 설정"에서 정함). 한 사람은 한 장소에 기록을 하나만
 * 남기므로(uk_restaurant_records_owner_place) 기록 수가 곧 맛객 수입니다. 기준에 못 미쳐 남은 장소는 맛집 상세가 "맛객 N명 중 M명이
 * 골랐어요"로 알려 줍니다. 화면 안내 문장도 같은 설정 값으로 만듭니다(공개 API /public/app-settings).
 *
 * <p>신고로 가려진 맛객의 기록은 보이지 않으므로 세지 않고, 내가 직접 기록한 곳과 하트·다녀온 곳은 조건과 상관없이 남깁니다(내
 * 다이어리·내 지도에 있는데 사라지지 않게). 내 지도·내 장소 목록(MyPlaceService.pins·list)·상세·최근 본 곳은 거르지 않습니다.
 */
@Component
public class AvoidedPlaces {
    /** 피하는 장소가 없을 때의 조건입니다. */
    private static final String NONE = "(false)";

    private final TasterDirectory tasters;
    private final OperationSettings settings;

    public AvoidedPlaces(TasterDirectory tasters, OperationSettings settings) {
        this.tasters = tasters;
        this.settings = settings;
    }

    /**
     * 그 장소가 보는 사람이 피하는 장소인지 보는 SQL 조건(참이면 피함)입니다. 장소 SQL에 "AND NOT (조건)"으로 넣어 묶음을 자르기 전에
     * 뺍니다(2026-12-22 점검 9번: 그동안은 요청마다 피하는 장소 ID를 모두 배열로 뽑아 = ANY로 넘겼음). 장소마다 그 장소의 공개 기록만
     * 보므로(기록 색인 idx_restaurant_records_place_visibility) 전체 장소 수와 상관없습니다. 고른 조건이 없거나 viewerId가 null이면
     * (로그인하지 않은 공개 보기) DB를 읽지 않고 "(false)"입니다. 늘 괄호로 감싸 앞 글자와 붙어도("AND NOT" 뒤) SQL이 깨지지 않습니다. hiddenIds는 HiddenTasters.idsExcept(viewerId) 값입니다.
     *
     * @param placeColumn 장소 ID 칼럼(코드의 고정 이름, 예: p.place_id)
     */
    public Sql condition(String placeColumn, UUID viewerId, String[] hiddenIds) {
        if (viewerId == null) return new Sql().add(NONE);
        String[] conditions = tasters.excludedConditions(viewerId).toArray(String[]::new);
        if (conditions.length == 0) return new Sql().add(NONE);
        int minTasters = settings.number(OperationSetting.AVOID_MIN_TASTERS);
        int numerator = settings.number(OperationSetting.AVOID_SHARE_NUMERATOR);
        int denominator = settings.number(OperationSetting.AVOID_SHARE_DENOMINATOR);
        // 기준 인원이 모두 기록했을 때 기준 비율을 넘으려면 고른 사람이 적어도 이만큼은 있어야 합니다(3명 중 3분의 2면 2명, 올림).
        int minPicked = Math.max(1, (minTasters * numerator + denominator - 1) / denominator);
        // picked: 그 장소의 조건마다 고른 맛객 수입니다. minPicked 아래는 먼저 걸러, 맛객 수(total)는 조건이 걸린 장소에서만 셉니다.
        // 안쪽 별칭은 모두 avoid_로 시작합니다. 부르는 쪽 칼럼(placeColumn, 예: r.place_id)과 같은 별칭이면 안쪽 표를 가리켜 모든 장소를 셉니다.
        // picked * 분모 >= total * 분자는 "분자/분모 이상"을 정수로 비교한 것입니다. 내가 기록·하트·다녀온 곳은 남깁니다.
        return new Sql()
                .add(
                        """
                        (NOT EXISTS (SELECT 1 FROM restaurant_records avoid_mine WHERE avoid_mine.place_id = %1$s AND avoid_mine.account_id = ?)
                         AND NOT EXISTS (SELECT 1 FROM user_place_likes avoid_l WHERE avoid_l.place_id = %1$s AND avoid_l.account_id = ?)
                         AND NOT EXISTS (SELECT 1 FROM user_place_visits avoid_v WHERE avoid_v.place_id = %1$s AND avoid_v.account_id = ?)
                         AND EXISTS (
                             SELECT 1 FROM (
                                 SELECT count(*) AS picked FROM restaurant_records avoid_r
                                 JOIN restaurant_record_visit_conditions avoid_c ON avoid_c.record_id = avoid_r.record_id
                                 WHERE avoid_r.place_id = %1$s AND avoid_r.visibility = 'PUBLIC'
                                   AND NOT (avoid_r.account_id = ANY(?::uuid[]))
                                   AND avoid_c.condition_name = ANY(?::text[])
                                 GROUP BY avoid_c.condition_name
                                 HAVING count(*) >= ?
                             ) avoided_pick
                             CROSS JOIN LATERAL (
                                 SELECT count(*) AS total FROM restaurant_records avoid_t
                                 WHERE avoid_t.place_id = %1$s AND avoid_t.visibility = 'PUBLIC'
                                   AND NOT (avoid_t.account_id = ANY(?::uuid[]))
                             ) avoided_total
                             WHERE avoided_total.total >= ? AND avoided_pick.picked * ? >= avoided_total.total * ?
                         ))"""
                                .formatted(placeColumn),
                        viewerId,
                        viewerId,
                        viewerId,
                        hiddenIds,
                        conditions,
                        minPicked,
                        hiddenIds,
                        minTasters,
                        denominator,
                        numerator);
    }

    /** condition이 피하는 장소가 없는 조건인지(고른 조건이 없음) 봅니다. 그때는 더 셀 것이 없어 DB를 읽지 않아도 됩니다. */
    public static boolean isNone(Sql condition) {
        return condition.text().equals(NONE);
    }
}
