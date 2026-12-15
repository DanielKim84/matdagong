-- 2026-12-15 취향 분류 OCCASION의 화면 이름을 다른 분류("맛·특징", "여행·나들이")처럼 가운뎃점 앞뒤를 띄우지 않은 "누구와·언제"로 맞췄습니다.
COMMENT ON COLUMN taste_tags.tag_group IS
    '태그 분류: CUISINE(음식 종류), TASTE(맛·특징), CAFE(카페·디저트), TRAVEL(여행·나들이), MOOD(뷰·분위기), '
    'OCCASION(누구와·언제), VISIT(매장 이용 — 기록의 매장 이용 조건과 피하고 싶은 조건).';
