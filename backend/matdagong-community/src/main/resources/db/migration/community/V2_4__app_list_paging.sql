-- 앱 목록 나눠 받기(2026-12-18): 알림함과 나를 구독한 사람을 서버가 20개씩(ListSlice.APP_PAGE_SIZE) 주고 화면이 끝에 닿으면
-- 이어 받습니다. 이어 읽기 위치(ListCursor)와 같은 순서의 색인을 둡니다.

-- 1) 알림함: (created_at, notification_id) 내림차순으로 이어 읽습니다(NotificationService.list). 예전 색인은 받는 사람·시각까지만
--    있어 같은 시각의 알림을 ID로 가를 수 없었으므로 ID까지 담은 색인으로 바꿉니다. 받는 사람별 안 읽은 수·모두 읽음·모두 지우기도
--    같은 앞부분(recipient_account_id)으로 이 색인을 씁니다.
DROP INDEX idx_user_notifications_recipient_created;
CREATE INDEX idx_user_notifications_recipient_paging
    ON user_notifications (recipient_account_id, created_at DESC, notification_id DESC);
COMMENT ON INDEX idx_user_notifications_recipient_paging IS
    '알림함 목록(최근 것부터 이어 읽기)과 받는 사람별 수·모두 읽음·모두 지우기용.';
COMMENT ON TABLE user_notifications IS
    '사용자별 알림함. 제목과 내용은 발생 시점에 저장해 장소·기록이 지워져도 남고, 운영 설정 NOTIFICATION_KEEP_DAYS 동안 보관한다. '
    '사용자가 지우면 지우고, 받는 사람이 탈퇴하면 받은 알림을, 구독한 사람이 탈퇴하면 그 사람을 가리키는 새 구독자 알림을 지운다. '
    '화면에는 최근 것부터 20개씩 나눠 보낸다(NotificationService.list).';

-- 2) 나를 구독한 사람: 유료 구독자 먼저, 그 안에서 최근에 구독한 사람부터 이어 읽습니다(SubscriptionService.subscribers).
--    subscription_type 내림차순이면 'PAID'가 'FREE'보다 앞입니다(값은 ck_user_subscriptions_type의 둘뿐). 이용 중인 구독만 읽으므로
--    부분 색인으로 둡니다. 맛객별 구독자 수·알림 받을 구독자를 찾는 idx_user_subscriptions_target_status는 그대로 씁니다.
CREATE INDEX idx_user_subscriptions_target_paging
    ON user_subscriptions (target_account_id, subscription_type DESC, started_dt DESC, subscription_id DESC)
    WHERE subscription_st = 'ACTIVE';
COMMENT ON INDEX idx_user_subscriptions_target_paging IS
    '나를 구독한 사람 목록(유료 먼저 · 최근 구독 순서로 이어 읽기)용. 이용 중인 구독만 담는다.';
