-- 2026-12-15 취향 분류 OCCASION의 화면 이름을 다른 분류("맛·특징", "여행·나들이")처럼 가운뎃점 앞뒤를 띄우지 않은 "누구와·언제"로 맞췄습니다.
COMMENT ON COLUMN restaurant_record_tags.tag_group IS
    '기록 태그 분류(커뮤니티 taste_tags.tag_group과 같은 값, 매장 이용 VISIT은 restaurant_record_visit_conditions에 따로 저장): '
    'CUISINE(음식 종류), TASTE(맛·특징), CAFE(카페·디저트), TRAVEL(여행·나들이), MOOD(뷰·분위기), OCCASION(누구와·언제).';
COMMENT ON TABLE restaurant_record_tags IS
    '맛객이 기록에 고른 취향 태그(음식 종류·맛·카페·디저트·여행·분위기·"누구와·언제"). 매장 이용 조건은 restaurant_record_visit_conditions에 따로 둔다.';
