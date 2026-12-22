-- 내가 구독한 맛객 목록 나눠 받기(2026-12-22): 구독 관리 목록을 서버가 최근에 구독한 것부터 20명씩(ListSlice.APP_PAGE_SIZE) 주고
-- 화면이 끝에 닿으면 이어 받습니다(SubscriptionService.subscriptions, 이어 읽기 위치 (started_dt, subscription_id)). 화면 곳곳의
-- "구독 중인지" 표시는 같은 순서의 ID 묶음(SubscriptionService.marks)으로 받습니다.
--
-- 예전 색인 idx_user_subscriptions_subscriber_status(subscriber_id, subscription_st, started_dt DESC)는 구독 ID가 없어 같은 시각의
-- 구독을 가를 수 없었으므로, 나를 구독한 사람 색인(idx_user_subscriptions_target_paging)처럼 이용 중인 구독만 담고 ID까지 둔 색인으로
-- 바꿉니다. 구독자만으로 찾는 다른 쿼리(만료 정리 · 탈퇴)는 uk_user_subscriptions_pair(subscriber_id, target_account_id)가 받습니다.
DROP INDEX idx_user_subscriptions_subscriber_status;
CREATE INDEX idx_user_subscriptions_subscriber_paging
    ON user_subscriptions (subscriber_id, started_dt DESC, subscription_id DESC)
    WHERE subscription_st = 'ACTIVE';
COMMENT ON INDEX idx_user_subscriptions_subscriber_paging IS
    '내가 구독한 맛객 목록(최근 구독 순서로 이어 읽기)·구독 ID 묶음·장소 모듈이 묻는 구독한 맛객용. 이용 중인 구독만 담는다.';
