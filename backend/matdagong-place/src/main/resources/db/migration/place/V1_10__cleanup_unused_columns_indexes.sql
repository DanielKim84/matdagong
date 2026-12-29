-- 출시 전 정리(2026-12-29 점검): 쓰지 않는 칼럼·색인을 지우고, 빠진 색인을 더하고, 지금 동작과 어긋난 설명을 고칩니다.

-- 1) 쓰지도 읽지도 않는 칼럼(기본값 now()만 들어감).
--    스토리에서 본 기록은 본 시각을 따지지 않고, 오래된 줄은 기록의 남긴 시각(restaurant_records.reg_dt)으로 지웁니다
--    (PlaceBrowseService.markStorySeen). 맛객 신뢰 재료는 고치지 않고 늘 지우고 새로 넣습니다(TasteTrustService.refresh).
ALTER TABLE story_seen_records DROP COLUMN seen_dt;
ALTER TABLE taster_trust_places DROP COLUMN upd_dt;

-- 2) 쓰이지 않는 색인. 빠른 저장·다녀온 곳을 저장한 시각 순서로 따로 보내던 목록이 없어져(내 장소 목록 MyPlaceService가 갈래를
--    합친 뒤 줄 세움) 계정으로 찾는 일은 기본 키로 충분합니다.
DROP INDEX idx_place_quick_drafts_account_date;
DROP INDEX idx_user_place_visits_account_date;

-- 3) 관리자 "태그 관리"의 이름·분류 바꾸기와 지우기 전 기록 수 세기(PlaceAdminLookups)는 태그 이름으로 찾습니다. 기본 키
--    (record_id, tag_name)는 이름으로 찾을 때 쓰이지 않아 이름이 앞인 색인을 둡니다(매장 이용 조건 표와 같게).
CREATE INDEX idx_restaurant_record_tags_name ON restaurant_record_tags (tag_name, record_id);
COMMENT ON INDEX idx_restaurant_record_tags_name IS
    '태그 이름으로 기록 찾기(관리자 태그 관리의 기록 수·이름·분류 바꾸기)용.';

-- 4) 관리자 "가린 사진" 목록은 (가린 시각, 종류, ID)를 모두 최신순(DESC)으로 이어 읽습니다(PlacePhotoModeration.blockedPhotos,
--    공통 PhotoModeration.BLOCKED_BEFORE). 색인 둘째 칸도 같은 방향으로 다시 만듭니다(커뮤니티 프로필 사진 색인과 같게).
DROP INDEX idx_restaurant_record_photos_blocked;
CREATE INDEX idx_restaurant_record_photos_blocked
    ON restaurant_record_photos (blocked_at DESC, photo_id DESC) WHERE blocked_at IS NOT NULL;
COMMENT ON INDEX idx_restaurant_record_photos_blocked IS '관리자 가린 사진 목록(기록 사진, 가린 시각 최신순)용.';
DROP INDEX idx_restaurant_record_menus_photo_blocked;
CREATE INDEX idx_restaurant_record_menus_photo_blocked
    ON restaurant_record_menus (photo_blocked_at DESC, menu_id DESC) WHERE photo_blocked_at IS NOT NULL;
COMMENT ON INDEX idx_restaurant_record_menus_photo_blocked IS '관리자 가린 사진 목록(메뉴 사진, 가린 시각 최신순)용.';

-- 5) 설명 고치기.
COMMENT ON COLUMN restaurant_record_tags.tag_name IS
    '태그 이름. 서버가 커뮤니티 태그 사전(taste_tags.tag_name)에서 이름을 찾아 없으면 저장을 막고, 분류도 사전 값으로 저장한다'
    '(PlaceRecordContentWriter). 관리자가 태그 이름·분류를 바꾸면 함께 바꾼다(PlaceAdminLookups).';
COMMENT ON INDEX idx_restaurant_record_visit_conditions_name IS
    '조건 이름으로 기록 찾기(관리자 태그 관리의 기록 수·이름 바꾸기)용. 피하고 싶은 조건으로 뺄 장소(AvoidedPlaces)는 기록 ID로 찾는다.';
COMMENT ON COLUMN restaurant_places.category IS
    '가게 분류. 제공처가 준 글자 그대로(카카오 "음식점 > 한식 > 국밥") 저장하고, 보여 주거나 분류 칩으로 묶을 때 첫 단계("한식")로 줄인다'
    '(화면 utils/format mainCategory와 서버 MyPlaceService.CUISINE_SQL이 같은 규칙). 처음 저장한 값을 유지한다.';
COMMENT ON COLUMN restaurant_places.upd_dt IS
    '기본 정보를 마지막으로 바꾼 시각. 카카오에서 확인한 값으로 갱신했거나 관리자가 가게 제보를 반영해 고친 때다.';
