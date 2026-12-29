-- 관리자 "새 사진" 수·목록을 색인으로 찾기(2026-12-29 사용자 결정).
-- 그동안은 사진마다 "다른 사람에게 보이기 시작한 시각"을 GREATEST(사진 올린 시각, 기록이 처음 공개된 시각)으로 그 자리에서 계산해 거르고
-- 줄 세웠습니다. 두 표에 걸친 식이라 색인을 탈 수 없어, 관리자 화면이 메뉴 수를 낼 때마다(AdminSummaryController) 모든 사진을 훑었습니다.
-- 이제 그 시각을 사진 줄에 적어 두고(PlaceRecordService.markPhotosShown) 색인으로 찾습니다(PlacePhotoModeration.newPhotos · countNewPhotos).
-- 기록이 한 번도 공개된 적 없으면 비워 둡니다. 나만 보기로 되돌려도 비우지 않습니다(first_published_at과 같은 규칙, 지금 공개인지는 기록 줄에서 봄).

ALTER TABLE restaurant_record_photos ADD COLUMN shown_at TIMESTAMPTZ;
ALTER TABLE restaurant_record_menus ADD COLUMN photo_shown_at TIMESTAMPTZ;

UPDATE restaurant_record_photos p SET shown_at = GREATEST(p.reg_dt, r.first_published_at)
FROM restaurant_records r WHERE r.record_id = p.record_id AND r.first_published_at IS NOT NULL;
UPDATE restaurant_record_menus m SET photo_shown_at = GREATEST(m.photo_reg_dt, r.first_published_at)
FROM restaurant_records r WHERE r.record_id = m.record_id AND r.first_published_at IS NOT NULL;

-- 새 사진은 가리지 않은 사진만 봅니다. 순서는 (보이기 시작한 시각, ID)입니다.
CREATE INDEX idx_restaurant_record_photos_shown
    ON restaurant_record_photos (shown_at, photo_id) WHERE blocked_at IS NULL AND shown_at IS NOT NULL;
CREATE INDEX idx_restaurant_record_menus_photo_shown
    ON restaurant_record_menus (photo_shown_at, menu_id) WHERE photo_blocked_at IS NULL AND photo_shown_at IS NOT NULL;

COMMENT ON COLUMN restaurant_record_photos.shown_at IS
    '사진이 다른 사람에게 보이기 시작한 시각(사진 올린 시각과 기록이 처음 공개된 시각 중 늦은 쪽). 기록이 공개된 적 없으면 비어 있다. '
    '관리자 "새 사진"의 순서·기준이다(PlacePhotoModeration).';
COMMENT ON COLUMN restaurant_record_menus.photo_shown_at IS
    '메뉴 사진이 다른 사람에게 보이기 시작한 시각(restaurant_record_photos.shown_at과 같은 규칙).';
