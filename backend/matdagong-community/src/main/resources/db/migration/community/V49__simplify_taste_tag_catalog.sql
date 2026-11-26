-- 2026-11-26 취향 태그 사전을 누구나 아는 넓은 이름으로 줄입니다(정리안 docs/ui/proposals/taste-tag-catalog-v2.md).
-- - 분류 8개 → 7개: 디저트·빵(DESSERT)을 카페(CAFE, 화면 이름 "카페·디저트")로 합칩니다.
-- - 취향 태그 91개 → 55개, 매장 이용 16개 → 14개. 빵 종류처럼 잘게 나뉜 태그는 넓은 태그 하나로 묶습니다.
-- - 이미 고른 태그(프로필 공개 스타일·추천 취향)는 지우지 않고 아래 옮김표대로 새 태그로 옮깁니다. 옮길 곳이 없는 태그만 빠집니다.
-- - 분류별로 고를 수 있는 수(서버 TasteTagGroup.maxSelections: 음식 종류·맛·카페 5개, 여행·뷰·"누구와 · 언제" 10개,
--   매장 이용 5개)를 넘게 된 사람은 표시 순서 앞에서부터 한도만큼 남깁니다.
-- 장소 DB의 기록 태그도 같은 옮김표로 맞춥니다(장소 V24). 두 표를 함께 고칩니다.

CREATE TEMPORARY TABLE new_taste_tags (
    tag_name VARCHAR(30) PRIMARY KEY,
    tag_group VARCHAR(20) NOT NULL,
    sort_order SMALLINT NOT NULL
) ON COMMIT DROP;
INSERT INTO new_taste_tags (tag_name, tag_group, sort_order) VALUES
    ('한식', 'CUISINE', 101),
    ('고기·구이', 'CUISINE', 102),
    ('국밥·찌개', 'CUISINE', 103),
    ('면·국수', 'CUISINE', 104),
    ('해산물·회', 'CUISINE', 105),
    ('일식', 'CUISINE', 106),
    ('중식', 'CUISINE', 107),
    ('양식', 'CUISINE', 108),
    ('분식', 'CUISINE', 109),
    ('치킨·피자·버거', 'CUISINE', 110),
    ('아시안', 'CUISINE', 111),
    ('술집', 'CUISINE', 112),
    ('비건·채식', 'CUISINE', 113),
    ('매콤·얼큰', 'TASTE', 201),
    ('순한 맛', 'TASTE', 202),
    ('담백한', 'TASTE', 203),
    ('국물이 진한', 'TASTE', 204),
    ('달콤한', 'TASTE', 205),
    ('불향', 'TASTE', 206),
    ('양이 넉넉한', 'TASTE', 207),
    ('가성비 좋은', 'TASTE', 208),
    ('커피 맛집', 'CAFE', 301),
    ('빵 맛집', 'CAFE', 302),
    ('디저트·케이크', 'CAFE', 303),
    ('브런치', 'CAFE', 304),
    ('대형 카페', 'CAFE', 305),
    ('한옥·전통찻집', 'CAFE', 306),
    ('작업하기 좋은', 'CAFE', 307),
    ('빙수·아이스크림', 'CAFE', 308),
    ('떡·전통 디저트', 'CAFE', 309),
    ('시그니처 음료', 'CAFE', 310),
    ('드라이브 코스', 'TRAVEL', 501),
    ('가는 길에 들르기 좋은', 'TRAVEL', 502),
    ('여행지 대표 맛집', 'TRAVEL', 503),
    ('현지인 단골집', 'TRAVEL', 504),
    ('시장 맛집', 'TRAVEL', 505),
    ('휴게소·국도변', 'TRAVEL', 506),
    ('산책·나들이 코스', 'TRAVEL', 507),
    ('오션뷰', 'MOOD', 601),
    ('자연 뷰', 'MOOD', 602),
    ('야경·노을', 'MOOD', 603),
    ('루프탑·테라스', 'MOOD', 604),
    ('통창·탁 트인', 'MOOD', 605),
    ('감성 인테리어', 'MOOD', 606),
    ('노포', 'MOOD', 607),
    ('조용한', 'MOOD', 608),
    ('고급스러운', 'MOOD', 609),
    ('혼자 가기 좋은', 'OCCASION', 701),
    ('데이트·기념일', 'OCCASION', 702),
    ('가족 외식', 'OCCASION', 703),
    ('아이와 함께', 'OCCASION', 704),
    ('친구 모임', 'OCCASION', 705),
    ('단체·회식', 'OCCASION', 706),
    ('술 한잔', 'OCCASION', 707),
    ('해장', 'OCCASION', 708),
    -- 매장 이용(VISIT) 이름은 장소 서비스 PlaceRecordModels.VISIT_CONDITIONS, 화면 models/place.ts와 같게 둡니다.
    ('주차 편리', 'VISIT', 801),
    ('주차 어려움', 'VISIT', 802),
    ('예약 권장', 'VISIT', 803),
    ('웨이팅 있는 곳', 'VISIT', 804),
    ('브레이크타임 있음', 'VISIT', 805),
    ('늦게까지 영업', 'VISIT', 806),
    ('반려동물 동반', 'VISIT', 807),
    ('노키즈존', 'VISIT', 808),
    ('아이 의자 있음', 'VISIT', 809),
    ('단체석·룸', 'VISIT', 810),
    ('테라스·야외석', 'VISIT', 811),
    ('포장 가능', 'VISIT', 812),
    ('친절 경험', 'VISIT', 813),
    ('불친절 경험', 'VISIT', 814);

-- 이름이 바뀌거나 다른 태그로 합쳐지는 옛 태그입니다. 여기 없고 새 목록에도 없는 옛 태그는 빠집니다.
CREATE TEMPORARY TABLE taste_tag_moves (
    old_name VARCHAR(30) PRIMARY KEY,
    new_name VARCHAR(30) NOT NULL
) ON COMMIT DROP;
INSERT INTO taste_tag_moves (old_name, new_name) VALUES
    ('백반·가정식', '한식'),
    ('국밥·탕·찌개', '국밥·찌개'),
    ('돈가스·튀김', '일식'),
    ('피자·버거', '치킨·피자·버거'),
    ('치킨', '치킨·피자·버거'),
    ('술집·이자카야', '술집'),
    ('로스터리', '커피 맛집'),
    ('베이커리 카페', '빵 맛집'),
    ('소금빵', '빵 맛집'),
    ('크루아상·페이스트리', '빵 맛집'),
    ('베이글', '빵 맛집'),
    ('식사빵·바게트', '빵 맛집'),
    ('도넛', '빵 맛집'),
    ('디저트 카페', '디저트·케이크'),
    ('케이크', '디저트·케이크'),
    ('구움과자', '디저트·케이크'),
    ('마카롱', '디저트·케이크'),
    ('타르트·파이', '디저트·케이크'),
    ('와플·크로플', '디저트·케이크'),
    ('브런치 카페', '브런치'),
    ('전통찻집·티하우스', '한옥·전통찻집'),
    ('한옥 카페', '한옥·전통찻집'),
    ('북카페', '작업하기 좋은'),
    ('공부·작업하기 좋은', '작업하기 좋은'),
    ('빙수', '빙수·아이스크림'),
    ('젤라또·아이스크림', '빙수·아이스크림'),
    ('향토 음식', '현지인 단골집'),
    ('바닷가 마을', '오션뷰'),
    ('산·숲 뷰', '자연 뷰'),
    ('강·호수 뷰', '자연 뷰'),
    ('논밭·시골 풍경', '자연 뷰'),
    ('정원이 예쁜', '자연 뷰'),
    ('야경', '야경·노을'),
    ('노을 명소', '야경·노을'),
    ('루프탑', '루프탑·테라스'),
    ('사진 찍기 좋은', '감성 인테리어'),
    ('혼밥', '혼자 가기 좋은'),
    ('혼자 카페', '혼자 가기 좋은'),
    ('데이트', '데이트·기념일'),
    ('기념일', '데이트·기념일'),
    ('부모님과 함께', '가족 외식'),
    ('접대·상견례', '가족 외식'),
    ('주차 공간 협소', '주차 어려움'),
    ('주차 불가', '주차 어려움'),
    ('24시간 영업', '늦게까지 영업');

-- 분류별로 고를 수 있는 수(서버 TasteTagGroup.maxSelections와 같게 둡니다).
CREATE TEMPORARY TABLE taste_tag_group_limits (
    tag_group VARCHAR(20) PRIMARY KEY,
    max_selections SMALLINT NOT NULL
) ON COMMIT DROP;
INSERT INTO taste_tag_group_limits (tag_group, max_selections) VALUES
    ('CUISINE', 5), ('TASTE', 5), ('CAFE', 5), ('TRAVEL', 10), ('MOOD', 10), ('OCCASION', 10), ('VISIT', 5);

-- 1) 새 태그를 사전에 넣습니다. 분류는 아직 옛 CHECK를 따르므로 이미 있는 분류 값(CAFE 등)만 씁니다.
INSERT INTO taste_tags (tag_name, tag_group, sort_order)
SELECT tag.tag_name, tag.tag_group, tag.sort_order
FROM new_taste_tags tag
WHERE NOT EXISTS (SELECT 1 FROM taste_tags existing WHERE existing.tag_name = tag.tag_name);

-- 2) 옛 태그를 고른 사람에게 새 태그를 붙입니다(이미 붙어 있으면 그대로).
INSERT INTO user_profile_tags (account_id, tag_id)
SELECT selected.account_id, new_tag.tag_id
FROM user_profile_tags selected
JOIN taste_tags old_tag ON old_tag.tag_id = selected.tag_id
JOIN taste_tag_moves move ON move.old_name = old_tag.tag_name
JOIN taste_tags new_tag ON new_tag.tag_name = move.new_name
ON CONFLICT DO NOTHING;

INSERT INTO user_preference_tags (account_id, tag_id, preference_type)
SELECT selected.account_id, new_tag.tag_id, selected.preference_type
FROM user_preference_tags selected
JOIN taste_tags old_tag ON old_tag.tag_id = selected.tag_id
JOIN taste_tag_moves move ON move.old_name = old_tag.tag_name
JOIN taste_tags new_tag ON new_tag.tag_name = move.new_name
ON CONFLICT DO NOTHING;

-- 3) 새 목록에 없는 태그를 고른 것과 사전에서 지웁니다.
DELETE FROM user_profile_tags
WHERE tag_id IN (SELECT tag_id FROM taste_tags WHERE tag_name NOT IN (SELECT tag_name FROM new_taste_tags));
DELETE FROM user_preference_tags
WHERE tag_id IN (SELECT tag_id FROM taste_tags WHERE tag_name NOT IN (SELECT tag_name FROM new_taste_tags));
DELETE FROM taste_tags WHERE tag_name NOT IN (SELECT tag_name FROM new_taste_tags);

-- 4) 남은 태그의 분류와 표시 순서를 새 목록대로 맞춥니다.
UPDATE taste_tags tag
SET tag_group = new_tag.tag_group, sort_order = new_tag.sort_order
FROM new_taste_tags new_tag
WHERE new_tag.tag_name = tag.tag_name;

-- 5) 합치면서 분류 한도를 넘은 사람은 표시 순서 앞에서부터 한도만큼 남깁니다.
DELETE FROM user_profile_tags selected
USING (
    SELECT picked.account_id, picked.tag_id,
           row_number() OVER (PARTITION BY picked.account_id, tag.tag_group ORDER BY tag.sort_order) AS rank_no,
           max_limit.max_selections
    FROM user_profile_tags picked
    JOIN taste_tags tag ON tag.tag_id = picked.tag_id
    JOIN taste_tag_group_limits max_limit ON max_limit.tag_group = tag.tag_group
) ranked
WHERE ranked.account_id = selected.account_id AND ranked.tag_id = selected.tag_id
  AND ranked.rank_no > ranked.max_selections;

DELETE FROM user_preference_tags selected
USING (
    SELECT picked.account_id, picked.tag_id,
           row_number() OVER (
               PARTITION BY picked.account_id, picked.preference_type, tag.tag_group ORDER BY tag.sort_order
           ) AS rank_no,
           max_limit.max_selections
    FROM user_preference_tags picked
    JOIN taste_tags tag ON tag.tag_id = picked.tag_id
    JOIN taste_tag_group_limits max_limit ON max_limit.tag_group = tag.tag_group
) ranked
WHERE ranked.account_id = selected.account_id AND ranked.tag_id = selected.tag_id
  AND ranked.rank_no > ranked.max_selections;

-- 6) 디저트·빵 분류에 들어온 제안은 합친 카페·디저트로 옮기고, 새 목록에 이미 있는 이름을 기다리는 제안은 정리합니다.
UPDATE taste_tag_requests SET tag_group = 'CAFE' WHERE tag_group = 'DESSERT';
DELETE FROM taste_tag_requests request
USING taste_tags tag
WHERE request.request_st = 'PENDING' AND request.request_type = 'TAG' AND lower(request.tag_name) = lower(tag.tag_name);

-- 7) 분류 값에서 DESSERT를 뺍니다.
ALTER TABLE taste_tags DROP CONSTRAINT ck_taste_tags_group;
ALTER TABLE taste_tags
    ADD CONSTRAINT ck_taste_tags_group
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION', 'VISIT'));

ALTER TABLE taste_tag_requests DROP CONSTRAINT ck_taste_tag_requests_group;
ALTER TABLE taste_tag_requests
    ADD CONSTRAINT ck_taste_tag_requests_group
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION', 'VISIT'));

COMMENT ON COLUMN taste_tags.tag_group IS
    '태그 분류: CUISINE(음식 종류), TASTE(맛·특징), CAFE(카페·디저트), TRAVEL(여행·나들이), MOOD(뷰·분위기), '
    'OCCASION(누구와 · 언제), VISIT(매장 이용 — 기록의 매장 이용 조건과 피하고 싶은 조건).';
COMMENT ON COLUMN taste_tags.sort_order IS '화면 표시 순서. 분류 시작값(CUISINE 100 … VISIT 800) + 분류 안 순번.';
