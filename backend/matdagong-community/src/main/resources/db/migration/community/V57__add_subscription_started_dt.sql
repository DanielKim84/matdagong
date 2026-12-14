-- 이번 구독을 시작한 시각(보드 16-02 "N부터 구독", 2026-12-11 사용자 결정).
-- reg_dt는 같은 맛객과의 관계 행을 처음 만든 시각이라, 해지했다가 다시 구독해도 옛 날짜가 남았습니다.
-- 다시 구독하면(SubscriptionService.activate) 그 시각으로 바꾸고, 무료 ↔ 유료 바꾸기 · 무료로 이어 가기는 같은 구독이라 그대로 둡니다.
-- 지금 있는 행은 다시 구독한 날을 알 수 없어 처음 구독한 시각으로 채웁니다.
ALTER TABLE user_subscriptions ADD COLUMN started_dt TIMESTAMPTZ;
UPDATE user_subscriptions SET started_dt = reg_dt;
ALTER TABLE user_subscriptions ALTER COLUMN started_dt SET NOT NULL;
ALTER TABLE user_subscriptions ALTER COLUMN started_dt SET DEFAULT now();

-- 구독 목록 두 곳(내가 구독한 맛객 · 나를 구독한 사람)은 이번 구독을 시작한 순서로 보여 줍니다.
DROP INDEX idx_user_subscriptions_target_status;
DROP INDEX idx_user_subscriptions_subscriber_status;
CREATE INDEX idx_user_subscriptions_target_status
    ON user_subscriptions (target_account_id, subscription_st, started_dt DESC);
CREATE INDEX idx_user_subscriptions_subscriber_status
    ON user_subscriptions (subscriber_id, subscription_st, started_dt DESC);

COMMENT ON COLUMN user_subscriptions.reg_dt IS '같은 맛객과의 구독 관계 행을 처음 만든 시각. 다시 구독해도 바뀌지 않는다.';
COMMENT ON COLUMN user_subscriptions.started_dt IS '이번 구독을 시작한 시각. 해지 뒤 다시 구독하면 그 시각으로 바뀌고, 무료 · 유료 바꾸기에는 그대로 둔다.';
