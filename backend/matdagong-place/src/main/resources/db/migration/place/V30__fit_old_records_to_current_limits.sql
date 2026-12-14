-- 2026-12-11: 한도를 줄이기 전(2026-11-30)에 쓴 옛 기록을 지금 규칙에 맞추고, 그 기록 때문에 남겨 둔 넓은 칸을 줄입니다
-- (사용자 결정). 화면 recordModel의 옛 기록 읽기(첫 줄 60자까지를 한 줄 추천으로 봄)도 함께 지웁니다.
-- 추천 이유는 "한 줄 추천(30자) + 줄바꿈 + 자세한 이야기(300자)" 한 칸입니다(화면 HEADLINE_MAX · DETAIL_MAX, 서버
-- CreatePlaceRecordRequest.reason 최대 331자, PlaceRecordContentWriter.validate의 첫 줄 5~30자).

-- ① 첫 줄이 30자를 넘는 기록: 한 줄 추천은 29자 + '…'로 줄이고, 원래 첫 줄은 이야기 앞에 붙여 내용이 사라지지 않게 합니다.
WITH parts AS (
    SELECT record_id,
           split_part(reason, E'\n', 1) AS headline,
           CASE WHEN position(E'\n' IN reason) > 0 THEN substr(reason, position(E'\n' IN reason) + 1) ELSE '' END AS detail
    FROM restaurant_records
)
UPDATE restaurant_records r
SET reason = left(p.headline, 29) || '…' || E'\n' || left(btrim(p.headline || E'\n' || p.detail, E' \n'), 300)
FROM parts p
WHERE r.record_id = p.record_id AND length(p.headline) > 30;

-- ② 이야기가 300자를 넘는 기록은 300자에서 자릅니다.
UPDATE restaurant_records
SET reason = split_part(reason, E'\n', 1) || E'\n' || left(substr(reason, position(E'\n' IN reason) + 1), 300)
WHERE position(E'\n' IN reason) > 0 AND length(substr(reason, position(E'\n' IN reason) + 1)) > 300;

ALTER TABLE restaurant_records ALTER COLUMN reason TYPE VARCHAR(331);

COMMENT ON COLUMN restaurant_records.reason IS
    '추천 이유(5~331자). 첫 줄이 한 줄 추천(5~30자, 꼭 남김), 나머지가 자세한 이야기(300자까지)이고 줄바꿈 하나로 잇는다.';

-- ③ 메뉴 가격은 이름 · 사진과 함께 꼭 남깁니다(서버 MenuInput.price @NotNull). 가격 없는 메뉴는 없어 칸만 필수로 바꿉니다.
-- 메뉴 사진은 사진 필수 전에 남긴 메뉴가 많아 칸은 비워 둘 수 있게 두고, 화면은 사진 없는 메뉴를 그대로 보여 줍니다.
ALTER TABLE restaurant_record_menus
    DROP CONSTRAINT ck_restaurant_record_menus_price,
    ALTER COLUMN price_amt SET NOT NULL,
    ADD CONSTRAINT ck_restaurant_record_menus_price CHECK (price_amt >= 0);

COMMENT ON COLUMN restaurant_record_menus.price_amt IS '메뉴 가격(원). 이름 · 사진과 함께 꼭 남긴다.';
COMMENT ON COLUMN restaurant_record_menus.photo_mime_type IS
    '메뉴 사진 형식(image/jpeg, image/png, image/webp). 새 메뉴는 사진이 꼭 있고, 사진 필수 전(2026-12)에 남긴 메뉴만 NULL.';
