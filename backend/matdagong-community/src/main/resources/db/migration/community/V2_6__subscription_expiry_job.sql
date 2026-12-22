-- 구독 만료·자동 연장을 읽기 요청에서 예약 작업으로 옮기기(2026-12-22 점검 10번).
-- 그동안은 구독 목록·맛객 목록을 열 때마다 읽기 요청 안에서 끝난 회차를 정리해 ACTIVE가 곧 "이용 중"이었습니다. 이제 정리는 1분마다
-- 도는 예약 작업(SubscriptionService.expireEndedSubscriptions)이 하므로, 정리 전에는 끝난 회차도 잠깐 ACTIVE로 남습니다. 읽는 쪽은
-- 회차의 end_dt까지 함께 보고 이용 중인지 정합니다(SubscriptionQueries). 표 구조는 그대로이고 설명만 고칩니다.
COMMENT ON COLUMN user_subscriptions.subscription_st IS
    '구독 상태: ACTIVE(이용 중이거나 끝난 회차를 아직 정리하기 전), INACTIVE(취소·만료). 지금 이용 중인지는 ACTIVE이면서 활성 회차의 '
    'end_dt가 없거나(무료) 지금보다 뒤인지로 본다. 끝난 회차 정리·자동 연장은 1분마다 도는 예약 작업이 한다. 다시 구독하면 같은 행을 '
    'ACTIVE로 되돌린다.';
COMMENT ON COLUMN user_subscription_history.period_st IS
    '회차 상태: ACTIVE(이용 중이거나 end_dt가 지났지만 아직 정리하기 전), EXPIRED(기간 만료), CANCELED(해지·무료 구독 교체·유료로 바꾸며 끝냄). '
    'end_dt가 지난 ACTIVE 회차는 1분마다 도는 예약 작업이 EXPIRED로 바꾸고 자동 연장이면 다음 회차를 연다. '
    '결제 대기·실패 상태는 정식 결제를 붙일 때 정한다.';
