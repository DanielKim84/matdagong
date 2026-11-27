-- 2026-11-27 유료 구독의 해지 예약. 유료 구독은 고른 개월 수로 자동 연장하고, 해지하면 바로 끝내지 않고 다음 연장만 멈춰
-- 이용 종료일까지 쓰게 합니다(결제한 구독료는 환불하지 않아서, 바로 끝내면 낸 기간을 잃음). 해지할 때 "끝나면 무료 구독으로
-- 이어 가기"를 고를 수 있고, 만료 때 서버(SubscriptionService.expireEndedSubscriptions)가 무료 구독으로 바꿉니다.
-- 결제를 붙이기 전이라 자동 연장 회차는 아직 만들지 않고, 자동 연장이 켜진 구독도 종료일에 끝납니다.

ALTER TABLE user_subscriptions
    ADD COLUMN auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN free_after_end BOOLEAN NOT NULL DEFAULT FALSE;

-- 무료 구독은 연장할 기간이 없어 늘 기본값이고, "끝나면 무료로 이어 가기"는 해지 예약(자동 연장 끔)한 유료 구독에만 있습니다.
ALTER TABLE user_subscriptions
    ADD CONSTRAINT ck_user_subscriptions_renewal
        CHECK ((subscription_type = 'PAID' OR (auto_renew AND NOT free_after_end)) AND NOT (auto_renew AND free_after_end));

-- 무료 구독 자리는 하나라 "끝나면 무료로 이어 가기"도 한 구독자에 한 건만 둡니다(새로 고르면 서버가 이전 것을 풉니다).
CREATE UNIQUE INDEX uk_user_subscriptions_free_after_end ON user_subscriptions (subscriber_id) WHERE free_after_end;

COMMENT ON COLUMN user_subscriptions.auto_renew IS
    '유료 구독 자동 연장: TRUE면 종료일에 같은 개월 수로 다시 결제, FALSE면 해지 예약(종료일까지 이용 후 끝남). 무료 구독은 늘 TRUE.';
COMMENT ON COLUMN user_subscriptions.free_after_end IS
    '해지 예약한 유료 구독이 끝나면 무료 구독으로 이어 갈지. 무료 구독은 한 명뿐이라 한 구독자의 구독 중 하나만 TRUE이고, '
    '만료 때 다른 무료 구독이 있으면 그것을 끝내고 바꾼다.';
