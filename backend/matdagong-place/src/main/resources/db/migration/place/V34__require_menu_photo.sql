-- 대표 메뉴는 이름 · 가격 · 사진을 함께 남깁니다(서버 MenuInput, 화면 recordValidation menuStepError).
-- 사진 필수 전(2026-12)에 남긴 사진 없는 메뉴를 지우고(2026-12-15 사용자 결정, 기록과 기록 사진은 그대로) 사진 칸을 필수로 바꿉니다.
-- 출시 전이라 옛 메뉴를 맞춰 주는 화면 · 서버 분기(사진 없는 메뉴 칸)를 두지 않기 위해서입니다.
DELETE FROM restaurant_record_menus WHERE photo_data IS NULL;

-- 지운 자리 때문에 비는 순서(sort_no)를 0부터 다시 매깁니다. 순서는 (record_id, sort_no) 고유 제약이 있어
-- 음수로 한 번 옮긴 뒤 제자리로 돌립니다(한 번에 바꾸면 중간에 겹칠 수 있음).
UPDATE restaurant_record_menus m
SET sort_no = -1 - ordered.new_sort_no
FROM (
    SELECT menu_id, row_number() OVER (PARTITION BY record_id ORDER BY sort_no) - 1 AS new_sort_no
    FROM restaurant_record_menus
) ordered
WHERE m.menu_id = ordered.menu_id;
UPDATE restaurant_record_menus SET sort_no = -1 - sort_no;

ALTER TABLE restaurant_record_menus
    DROP CONSTRAINT ck_restaurant_record_menus_photo_pair,
    DROP CONSTRAINT ck_restaurant_record_menus_photo_mime,
    ALTER COLUMN photo_data SET NOT NULL,
    ALTER COLUMN photo_mime_type SET NOT NULL,
    ADD CONSTRAINT ck_restaurant_record_menus_photo_mime
      CHECK (photo_mime_type IN ('image/jpeg', 'image/png', 'image/webp'));

COMMENT ON TABLE restaurant_record_menus IS '맛객 기록의 대표 메뉴. 이름 · 가격 · 사진을 함께 남긴다(최대 5개).';
COMMENT ON COLUMN restaurant_record_menus.photo_data IS '메뉴 사진 파일 데이터(메뉴마다 한 장, 꼭 있음).';
COMMENT ON COLUMN restaurant_record_menus.photo_mime_type IS '메뉴 사진 형식(image/jpeg, image/png, image/webp).';
