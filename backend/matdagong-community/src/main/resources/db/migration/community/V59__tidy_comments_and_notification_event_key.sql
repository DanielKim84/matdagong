-- 2026-12-16 정리: 설명을 지금 동작에 맞추고, 늘 값이 들어가는 알림 이벤트 키를 NOT NULL로 둡니다.
-- - 자동 연장(auto_renew): 결제 연동 전이라 종료일에 같은 개월 수의 0원 회차를 이어 엽니다(SubscriptionService.renew).
--   V54 설명("다음 회차를 만들지 않고 종료일에 끝난다")은 그 뒤 바뀐 동작과 어긋났습니다.
-- - 피하고 싶은 조건(user_excluded_tags): 내 목록이 아니라 발견·피드·스토리·맛객 프로필에서, 여러 맛객이 함께 고른 곳만 뺍니다
--   (place 모듈 AvoidedPlaces, 2026-12-15).
-- - 알림 event_key: 알림을 만드는 곳이 모두 키를 넣으므로(NotificationService.insert) 부분 색인 대신 NOT NULL + 일반 고유 색인으로 둡니다.

COMMENT ON COLUMN user_subscriptions.auto_renew IS
    '유료 구독 자동 연장: TRUE면 종료일에 같은 개월 수로 다음 회차를 이어 열고, FALSE면 해지 예약(종료일까지 이용 후 끝남). '
    '무료 구독은 늘 TRUE. 결제 연동 전이라 이어 여는 회차는 0원이다(SubscriptionService.renew).';
COMMENT ON TABLE user_excluded_tags IS
    '나만 보는 피하고 싶은 조건(VISIT 태그 중 visit_role이 AVOID·BOTH인 것, 최대 10개). 공개 기록을 남긴 맛객 3명 이상 중 '
    '3분의 2 이상이 같은 조건을 고른 맛집은 발견·피드·스토리·맛객 프로필에서 뺀다(place 모듈 AvoidedPlaces). '
    '내가 기록·하트·다녀온 곳은 빼지 않는다. 다른 사용자에게 보이지 않는다.';

ALTER TABLE user_notifications ALTER COLUMN event_key SET NOT NULL;
DROP INDEX uk_user_notifications_recipient_event;
CREATE UNIQUE INDEX uk_user_notifications_recipient_event ON user_notifications(recipient_account_id, event_key);
COMMENT ON COLUMN user_notifications.event_key IS
    '같은 이벤트 재전송으로 알림이 중복 생성되지 않게 하는 식별자(예: 새 기록 알림은 기록 ID). 받는 사람마다 고유하다.';
