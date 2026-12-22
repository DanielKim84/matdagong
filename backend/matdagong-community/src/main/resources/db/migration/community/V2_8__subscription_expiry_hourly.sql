-- 구독 만료 예약 작업을 1분마다에서 1시간마다(매시 정각)로 줄이기(2026-12-22 사용자 결정).
-- 1분마다 DB를 깨우면 개발 DB(Neon)가 잠들지 못해 무료 사용 시간을 계속 씁니다. 대신 자동 연장·"끝나면 무료로 이어 가기"를 고른
-- 구독은 end_dt가 지나도 예약 작업이 이어 줄 때까지(최대 2시간) 이용 중으로 봐, 그 사이 구독이 끊겨 보이지 않게 합니다
-- (SubscriptionQueries.RENEWAL_GRACE). 표 구조는 그대로이고 V2_6의 설명만 고칩니다.
COMMENT ON COLUMN user_subscriptions.subscription_st IS
    '구독 상태: ACTIVE(이용 중이거나 끝난 회차를 아직 정리하기 전), INACTIVE(취소·만료). 지금 이용 중인지는 ACTIVE이면서 활성 회차의 '
    'end_dt가 없거나(무료) 지금보다 뒤인지로 보고, 자동 연장·끝나면 무료로 이어 가기를 고른 구독은 end_dt 뒤 2시간까지도 이용 중으로 본다. '
    '끝난 회차 정리·자동 연장은 1시간마다 도는 예약 작업이 한다. 다시 구독하면 같은 행을 ACTIVE로 되돌린다.';
COMMENT ON COLUMN user_subscription_history.period_st IS
    '회차 상태: ACTIVE(이용 중이거나 end_dt가 지났지만 아직 정리하기 전), EXPIRED(기간 만료), CANCELED(해지·무료 구독 교체·유료로 바꾸며 끝냄). '
    'end_dt가 지난 ACTIVE 회차는 1시간마다 도는 예약 작업이 EXPIRED로 바꾸고 자동 연장이면 다음 회차를 연다. '
    '결제 대기·실패 상태는 정식 결제를 붙일 때 정한다.';
