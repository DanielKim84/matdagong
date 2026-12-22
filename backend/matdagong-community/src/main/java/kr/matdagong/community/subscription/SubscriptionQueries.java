package kr.matdagong.community.subscription;

/**
 * "지금 이용 중인 구독" SQL 조건입니다(2026-12-22 점검 10번). 끝난 회차 정리·자동 연장은 1시간마다 도는 예약 작업
 * (SubscriptionService.expireEndedSubscriptions)이 하고 읽기 요청은 정리하지 않으므로, 읽는 쪽은 정리 전이어도 끝난 회차를 이용 중으로
 * 보지 않도록 늘 회차의 end_dt를 함께 봅니다: 구독 행이 ACTIVE이고 활성 회차의 end_dt가 없거나(무료) 지금보다 뒤여야 합니다.
 *
 * <p>다만 자동 연장(다음 회차를 엶)·"끝나면 무료로 이어 가기"(무료 구독으로 바뀜)를 고른 구독은 end_dt가 지나도 예약 작업이 이어 줄
 * 때까지 이용 중으로 봅니다(2026-12-22 사용자 결정: 예약 작업을 1분에서 1시간마다로 줄여 개발 DB가 잠들 수 있게 하되, 이어 갈 구독이 그
 * 사이 끊겨 보이지 않게 함). 이 너그러운 시간은 예약 작업 간격보다 넉넉한 {@link #RENEWAL_GRACE}까지만이라, 예약 작업이 오래 멈춰도 끝없이
 * 이용 중으로 남지 않습니다. 어떤 구독을 이어 가는지는 예약 작업(SubscriptionService.expireEnded)의 갈래와 같게 둡니다. 결제를 붙여 연장
 * 결제가 실패하면 예약 작업이 그 구독을 끝내므로, 실패한 구독도 그 예약 작업 전까지(최대 1시간) 이용 중으로 보일 수 있습니다
 * (docs/subscription-payment.md).
 *
 * <p>구독 목록·나를 구독한 사람·구독자 수(맛객 목록·관리자 화면)·구독 여부(맛객 탭 거르기·장소 모듈 TasterDirectory.subscriptions로
 * 피드 구독 갈래·스토리 줄·발견 거르기)·구독 맛객 새 기록 알림 대상이 모두 이 조건을 씁니다. 하나를 바꾸면 모두 함께 바뀝니다.
 */
public final class SubscriptionQueries {
    /**
     * 이어 갈 구독(자동 연장·무료로 이어 가기)을 end_dt가 지난 뒤에도 이용 중으로 보는 시간입니다. 예약 작업 간격(1시간,
     * SubscriptionService.expireEndedSubscriptions의 cron)보다 넉넉하게 둡니다.
     */
    static final String RENEWAL_GRACE = "interval '2 hours'";

    /**
     * "내 구독"을 읽는 FROM·WHERE입니다: 프로필이 있는 맛객이고 지금 이용 중인 회차가 있는 구독. 구독 관리 목록·구독 ID 묶음·맛객 한
     * 명(SubscriptionService)과 장소 모듈의 피드 구독 갈래·스토리 줄·발견 거르기(TasterDirectoryAdapter.subscriptions)가 함께 씁니다.
     * 모두 같은 조건이어야 화면 구독 관리 칩의 수(ID 묶음으로 셈)와 목록 줄 수, 스토리 줄 맛객이 맞습니다. 첫 번째 ?가 구독자 ID입니다.
     */
    public static final String MINE_FROM =
            """
            FROM user_subscriptions s
            JOIN user_profiles p ON p.account_id = s.target_account_id
            JOIN user_subscription_history period ON period.subscription_id = s.subscription_id AND %s
            WHERE s.subscriber_id = ? AND s.subscription_st = 'ACTIVE'
            """
                    .formatted(currentPeriod("s"));

    /**
     * 내 구독의 순서입니다(최근에 구독한 것부터, 같으면 구독 ID 큰 것부터). 색인 idx_user_subscriptions_subscriber_paging과 같습니다.
     * 장소 모듈 스토리 줄도 다른 순서 열쇠가 같으면 이 순서(구독 시작 시각)를 따릅니다(PlaceBrowseService.stories).
     */
    public static final String MINE_ORDER = "ORDER BY s.started_dt DESC, s.subscription_id DESC\n";

    private SubscriptionQueries() {}

    /**
     * 회차 별칭 period를 이미 이어 붙인(JOIN) 쿼리에 붙이는 "지금 이용 중인 회차" 조건입니다.
     *
     * @param subscription 같은 쿼리의 user_subscriptions 별칭(자동 연장·무료로 이어 가기 여부를 읽음)
     */
    public static String currentPeriod(String subscription) {
        return periodIsCurrent("period", subscription);
    }

    /**
     * 구독 행(별칭 alias)이 지금 이용 중인지 보는 조건입니다. 회차를 따로 이어 붙이지 않은 쿼리(구독자 수·구독 여부)에 씁니다. 활성 회차는
     * 구독마다 하나뿐입니다(uk_subscription_history_active).
     */
    public static String isCurrent(String alias) {
        return ("%1$s.subscription_st = 'ACTIVE' AND EXISTS (SELECT 1 FROM user_subscription_history current_period"
                        + " WHERE current_period.subscription_id = %1$s.subscription_id AND %2$s)")
                .formatted(alias, periodIsCurrent("current_period", alias));
    }

    /**
     * 활성 회차(별칭 period)가 지금 이용 중인지입니다: 끝나지 않았거나, 이어 갈 구독이고 끝난 지 RENEWAL_GRACE가 안 됐거나. 이어 가는
     * 갈래(auto_renew이고 개월 수가 있으면 연장, 아니면 free_after_end면 무료로)는 SubscriptionService.expireEnded와 같습니다.
     */
    private static String periodIsCurrent(String period, String subscription) {
        return ("%1$s.period_st = 'ACTIVE' AND (%1$s.end_dt IS NULL OR %1$s.end_dt > now()"
                        + " OR (((%2$s.auto_renew AND %1$s.term_months IS NOT NULL) OR %2$s.free_after_end)"
                        + " AND %1$s.end_dt > now() - %3$s))")
                .formatted(period, subscription, RENEWAL_GRACE);
    }
}
