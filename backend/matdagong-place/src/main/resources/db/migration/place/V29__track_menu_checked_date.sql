-- 2026-12-08: 맛집 상세 "대표 메뉴" 가격 옆에 "N개월 전 기록"을 보여 주려고, 메뉴마다 맛객이 이름·가격을 적은 날을 둡니다.
-- 기록 수정일(restaurant_records.upd_dt)은 공개 설정만 바꿔도 올라가서 쓰지 않습니다. 서버(PlaceRecordContentWriter
-- replaceMenus)가 메뉴를 새로 넣거나 이름·가격이 바뀔 때만 now()로 바꾸고, 순서·사진만 바뀌면 그대로 둡니다.
-- 이미 있는 메뉴는 그 기록을 처음 남긴 날로 채웁니다.

ALTER TABLE restaurant_record_menus ADD COLUMN checked_dt TIMESTAMPTZ;

UPDATE restaurant_record_menus m
SET checked_dt = r.reg_dt
FROM restaurant_records r
WHERE r.record_id = m.record_id;

ALTER TABLE restaurant_record_menus
    ALTER COLUMN checked_dt SET NOT NULL,
    ALTER COLUMN checked_dt SET DEFAULT now();

COMMENT ON COLUMN restaurant_record_menus.checked_dt IS
    '맛객이 이 메뉴의 이름·가격을 적은 시각. 새로 넣거나 이름·가격이 바뀔 때만 바뀐다(순서·사진·공개 설정 변경은 그대로). '
    '맛집 상세 대표 메뉴의 "N개월 전 기록"에 쓴다.';
