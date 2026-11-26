-- 2026-11-26 커뮤니티 태그 사전 정리(커뮤니티 V49)에 맞춰 기록 태그와 매장 이용 조건 이름을 옮깁니다.
-- 기록 태그는 이름 문자열로 저장하므로 커뮤니티와 같은 옮김표로 새 이름·분류를 정하고, 새 목록에 없는 태그는 지웁니다.
-- 디저트·빵(DESSERT) 분류는 카페(CAFE, "카페·디저트")로 합쳐 CHECK에서 뺍니다.
-- 합치면서 한 기록의 한 분류가 한도(서버 TasteTagGroup.maxSelections: 음식 종류·맛·카페 5개, 여행·뷰·"누구와 · 언제" 10개)를
-- 넘으면 표시 순서 앞에서부터 한도만큼 남깁니다. 두 표(커뮤니티 V49와 이 파일)를 함께 고칩니다.

CREATE TEMPORARY TABLE new_record_tags (
    tag_name VARCHAR(40) PRIMARY KEY,
    tag_group VARCHAR(20) NOT NULL,
    sort_order SMALLINT NOT NULL
) ON COMMIT DROP;
INSERT INTO new_record_tags (tag_name, tag_group, sort_order) VALUES
    ('한식', 'CUISINE', 101), ('고기·구이', 'CUISINE', 102), ('국밥·찌개', 'CUISINE', 103), ('면·국수', 'CUISINE', 104),
    ('해산물·회', 'CUISINE', 105), ('일식', 'CUISINE', 106), ('중식', 'CUISINE', 107), ('양식', 'CUISINE', 108),
    ('분식', 'CUISINE', 109), ('치킨·피자·버거', 'CUISINE', 110), ('아시안', 'CUISINE', 111), ('술집', 'CUISINE', 112),
    ('비건·채식', 'CUISINE', 113),
    ('매콤·얼큰', 'TASTE', 201), ('순한 맛', 'TASTE', 202), ('담백한', 'TASTE', 203), ('국물이 진한', 'TASTE', 204),
    ('달콤한', 'TASTE', 205), ('불향', 'TASTE', 206), ('양이 넉넉한', 'TASTE', 207), ('가성비 좋은', 'TASTE', 208),
    ('커피 맛집', 'CAFE', 301), ('빵 맛집', 'CAFE', 302), ('디저트·케이크', 'CAFE', 303), ('브런치', 'CAFE', 304),
    ('대형 카페', 'CAFE', 305), ('한옥·전통찻집', 'CAFE', 306), ('작업하기 좋은', 'CAFE', 307),
    ('빙수·아이스크림', 'CAFE', 308), ('떡·전통 디저트', 'CAFE', 309), ('시그니처 음료', 'CAFE', 310),
    ('드라이브 코스', 'TRAVEL', 501), ('가는 길에 들르기 좋은', 'TRAVEL', 502), ('여행지 대표 맛집', 'TRAVEL', 503),
    ('현지인 단골집', 'TRAVEL', 504), ('시장 맛집', 'TRAVEL', 505), ('휴게소·국도변', 'TRAVEL', 506),
    ('산책·나들이 코스', 'TRAVEL', 507),
    ('오션뷰', 'MOOD', 601), ('자연 뷰', 'MOOD', 602), ('야경·노을', 'MOOD', 603), ('루프탑·테라스', 'MOOD', 604),
    ('통창·탁 트인', 'MOOD', 605), ('감성 인테리어', 'MOOD', 606), ('노포', 'MOOD', 607), ('조용한', 'MOOD', 608),
    ('고급스러운', 'MOOD', 609),
    ('혼자 가기 좋은', 'OCCASION', 701), ('데이트·기념일', 'OCCASION', 702), ('가족 외식', 'OCCASION', 703),
    ('아이와 함께', 'OCCASION', 704), ('친구 모임', 'OCCASION', 705), ('단체·회식', 'OCCASION', 706),
    ('술 한잔', 'OCCASION', 707), ('해장', 'OCCASION', 708);

CREATE TEMPORARY TABLE record_tag_moves (
    old_name VARCHAR(40) PRIMARY KEY,
    new_name VARCHAR(40) NOT NULL
) ON COMMIT DROP;
INSERT INTO record_tag_moves (old_name, new_name) VALUES
    ('백반·가정식', '한식'), ('국밥·탕·찌개', '국밥·찌개'), ('돈가스·튀김', '일식'), ('피자·버거', '치킨·피자·버거'),
    ('치킨', '치킨·피자·버거'), ('술집·이자카야', '술집'),
    ('로스터리', '커피 맛집'), ('베이커리 카페', '빵 맛집'), ('소금빵', '빵 맛집'), ('크루아상·페이스트리', '빵 맛집'),
    ('베이글', '빵 맛집'), ('식사빵·바게트', '빵 맛집'), ('도넛', '빵 맛집'),
    ('디저트 카페', '디저트·케이크'), ('케이크', '디저트·케이크'), ('구움과자', '디저트·케이크'), ('마카롱', '디저트·케이크'),
    ('타르트·파이', '디저트·케이크'), ('와플·크로플', '디저트·케이크'), ('브런치 카페', '브런치'),
    ('전통찻집·티하우스', '한옥·전통찻집'), ('한옥 카페', '한옥·전통찻집'), ('북카페', '작업하기 좋은'),
    ('공부·작업하기 좋은', '작업하기 좋은'), ('빙수', '빙수·아이스크림'), ('젤라또·아이스크림', '빙수·아이스크림'),
    ('향토 음식', '현지인 단골집'), ('바닷가 마을', '오션뷰'),
    ('산·숲 뷰', '자연 뷰'), ('강·호수 뷰', '자연 뷰'), ('논밭·시골 풍경', '자연 뷰'), ('정원이 예쁜', '자연 뷰'),
    ('야경', '야경·노을'), ('노을 명소', '야경·노을'), ('루프탑', '루프탑·테라스'), ('사진 찍기 좋은', '감성 인테리어'),
    ('혼밥', '혼자 가기 좋은'), ('혼자 카페', '혼자 가기 좋은'), ('데이트', '데이트·기념일'), ('기념일', '데이트·기념일'),
    ('부모님과 함께', '가족 외식'), ('접대·상견례', '가족 외식');

-- 옮긴 이름이 겹치면(예: 소금빵·베이글 → 빵 맛집) 기본 키(record_id, tag_name)가 겹치므로 하나만 남기고,
-- 분류마다 한도를 넘는 것은 표시 순서 뒤쪽을 뺍니다.
CREATE TEMPORARY TABLE moved_record_tags ON COMMIT DROP AS
SELECT record_id, tag_name, tag_group
FROM (
    SELECT moved.record_id, moved.tag_name, tag.tag_group,
           row_number() OVER (PARTITION BY moved.record_id, tag.tag_group ORDER BY tag.sort_order) AS rank_no
    FROM (
        SELECT DISTINCT record.record_id, coalesce(move.new_name, record.tag_name) AS tag_name
        FROM restaurant_record_tags record
        LEFT JOIN record_tag_moves move ON move.old_name = record.tag_name
    ) moved
    JOIN new_record_tags tag ON tag.tag_name = moved.tag_name
) ranked
WHERE rank_no <= CASE WHEN tag_group IN ('TRAVEL', 'MOOD', 'OCCASION') THEN 10 ELSE 5 END;

DELETE FROM restaurant_record_tags;

ALTER TABLE restaurant_record_tags DROP CONSTRAINT ck_restaurant_record_tags_group;
ALTER TABLE restaurant_record_tags
    ADD CONSTRAINT ck_restaurant_record_tags_group
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION'));

INSERT INTO restaurant_record_tags (record_id, tag_name, tag_group)
SELECT record_id, tag_name, tag_group FROM moved_record_tags;

-- 매장 이용 조건: 주차 공간 협소·주차 불가 → 주차 어려움, 24시간 영업 → 늦게까지 영업(장소 서비스 PlaceRecordModels.VISIT_CONDITIONS).
INSERT INTO restaurant_record_visit_conditions (record_id, condition_name)
SELECT record_id, CASE WHEN condition_name = '24시간 영업' THEN '늦게까지 영업' ELSE '주차 어려움' END
FROM restaurant_record_visit_conditions
WHERE condition_name IN ('주차 공간 협소', '주차 불가', '24시간 영업')
ON CONFLICT DO NOTHING;
DELETE FROM restaurant_record_visit_conditions WHERE condition_name IN ('주차 공간 협소', '주차 불가', '24시간 영업');

COMMENT ON COLUMN restaurant_record_tags.tag_group IS
    '기록 태그 분류(커뮤니티 taste_tags.tag_group과 같은 값, 매장 이용 VISIT은 restaurant_record_visit_conditions에 따로 저장): '
    'CUISINE(음식 종류), TASTE(맛·특징), CAFE(카페·디저트), TRAVEL(여행·나들이), MOOD(뷰·분위기), OCCASION(누구와 · 언제).';
COMMENT ON TABLE restaurant_record_tags IS
    '맛객이 기록에 고른 취향 태그(음식 종류·맛·카페·디저트·여행·분위기·"누구와 · 언제"). 매장 이용 조건은 restaurant_record_visit_conditions에 따로 둔다.';
COMMENT ON TABLE restaurant_record_visit_conditions IS
    '직접 방문해 확인한 맛집의 매장 이용 조건. 이름은 커뮤니티 태그 사전의 매장 이용(VISIT) 태그와 같고, '
    '장소 서비스가 저장 전에 정해진 14개 이름(PlaceRecordModels.VISIT_CONDITIONS)인지 검사한다.';
