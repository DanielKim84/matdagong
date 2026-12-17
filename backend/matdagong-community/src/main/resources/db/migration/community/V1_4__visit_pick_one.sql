-- 매장 이용(VISIT) 태그의 "하나만 고르기" 묶음을 앱·서버 코드 대신 태그 사전에 둡니다(2026-12-17).
-- 전에는 같은 14개 이름과 주차·응대 경험 짝이 앱(models/place.ts)과 장소 모듈(PlaceRecordModels)에 따로 적혀 있어
-- 관리자 화면에서 매장 이용 태그를 바꿀 수 없었습니다. 이제 기록하기·발견 필터·피하고 싶은 조건 모두 이 사전을 읽습니다.
ALTER TABLE taste_tags ADD COLUMN pick_one_key VARCHAR(20);
ALTER TABLE taste_tags ADD CONSTRAINT ck_taste_tags_pick_one CHECK (pick_one_key IS NULL OR tag_group = 'VISIT');

COMMENT ON COLUMN taste_tags.pick_one_key IS
    '매장 이용(VISIT) 태그의 하나만 고르기 묶음. 같은 값끼리는 기록 하나에 하나만 남긴다(예: 주차 편리·주차 어려움). '
    '묶음이 없으면 NULL. 관리자 "태그 관리"에서 짝을 정한다.';
COMMENT ON TABLE taste_tags IS
    '취향 태그(맛객 프로필에 공개 · 맛객 취향 % 계산)·피하고 싶은 조건·기록의 매장 이용 조건이 함께 쓰는 태그 사전(7개 분류 tag_group). '
    '장소 서비스의 기록 태그·매장 이용 조건은 이 이름(tag_name)과 같게 저장하고, 매장 이용 조건은 저장할 때 이 사전의 VISIT 태그인지 확인한다. '
    '내용은 다공 관리자 "태그 관리"에서 바꾼다.';

UPDATE taste_tags SET pick_one_key = 'PARKING' WHERE tag_name IN ('주차 편리', '주차 어려움');
UPDATE taste_tags SET pick_one_key = 'SERVICE' WHERE tag_name IN ('친절 경험', '불친절 경험');
