-- 2026-11-27 정리: 설명을 지금 이름·동작에 맞춥니다(구조는 그대로).
-- - "피하고 싶은 매장 이용 조건"은 화면 이름이 "피하고 싶은 조건"으로 바뀌었습니다.
-- - 자동 연장(auto_renew)은 결제를 붙이기 전이라 아직 다시 결제하지 않고 종료일에 끝납니다(SubscriptionService.expireEndedSubscriptions).

COMMENT ON COLUMN taste_tags.visit_role IS
    '매장 이용(VISIT) 태그의 역할: SEEK(찾아가는 이유, 발견 필터), AVOID(피하는 이유, 피하고 싶은 조건), '
    'BOTH(사람마다 다름, 두 곳 모두). 다른 분류는 NULL. 기록하기의 매장 이용은 역할과 관계없이 모두 고른다.';
COMMENT ON TABLE user_excluded_tags IS
    '나만 보는 피하고 싶은 조건(VISIT 태그 중 visit_role이 AVOID·BOTH인 것, 최대 10개). 이 조건이 있는 맛집은 내 목록·지도에서 뺀다. '
    '다른 사용자에게 보이지 않는다.';
COMMENT ON COLUMN user_subscriptions.auto_renew IS
    '유료 구독 자동 연장: TRUE면 종료일에 같은 개월 수로 다시 결제, FALSE면 해지 예약(종료일까지 이용 후 끝남). 무료 구독은 늘 TRUE. '
    '결제 연동 전이라 지금은 TRUE여도 다음 회차를 만들지 않고 종료일에 끝난다.';
