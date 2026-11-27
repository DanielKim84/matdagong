-- 2026-11-27 정리: 다녀온 곳 근거에서 예전 '다녀왔어요' 하트(HEART)를 없앱니다. 그 하트는 V18에서 지웠고 지금은 HEART를
-- 새로 만들지 않습니다. 남은 HEART 행은 RECORD와 똑같이 다뤄 왔으므로(빠른 저장을 지워도 남고, 빠른 저장이 덮지 않음)
-- RECORD로 바꿔 동작은 그대로 둡니다. 서버는 QUICK_SAVE·RECORD만 씁니다(PlaceVisitService.VisitSource).

UPDATE user_place_visits SET visit_source = 'RECORD' WHERE visit_source = 'HEART';

ALTER TABLE user_place_visits DROP CONSTRAINT ck_user_place_visits_source;
ALTER TABLE user_place_visits
    ADD CONSTRAINT ck_user_place_visits_source CHECK (visit_source IN ('QUICK_SAVE', 'RECORD'));

COMMENT ON TABLE user_place_visits IS
    '사용자가 직접 다녀온 장소(빠른 저장·기록). 기록을 지워도 남아 내 지도의 다녀온 곳에 보이고, 위치 확인 없이 언제든 기록할 수 있다. '
    '만족했는지는 알 수 없어 맛객 경험 신뢰에는 세지 않는다.';
COMMENT ON COLUMN user_place_visits.visit_source IS
    '다녀온 근거: QUICK_SAVE는 빠른 저장(빠른 저장을 지우면 함께 빠짐), RECORD는 기록한 적 있음(기록을 지워도 남고 빠른 저장이 덮지 않음).';
