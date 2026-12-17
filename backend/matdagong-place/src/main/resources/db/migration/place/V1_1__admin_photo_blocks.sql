-- 다공 관리자(dagong-admin)에서 기록·메뉴 사진을 가리고(2026-12-16) 그 처리 기록을 남깁니다.
-- 가린 사진은 사진 주소가 원본 대신 "가려진 사진" 이미지를 돌려줍니다(PlacePhotoService, ImageResponses). 되돌리면 네 칸을 비웁니다.

ALTER TABLE restaurant_record_photos
    ADD COLUMN blocked_at TIMESTAMPTZ,
    ADD COLUMN blocked_by UUID,
    ADD COLUMN block_reason VARCHAR(20),
    ADD COLUMN block_memo VARCHAR(300),
    ADD CONSTRAINT ck_restaurant_record_photos_block
        CHECK ((blocked_at IS NULL) = (blocked_by IS NULL) AND (blocked_at IS NULL) = (block_reason IS NULL)),
    ADD CONSTRAINT ck_restaurant_record_photos_block_reason
        CHECK (block_reason IN ('ILLEGAL', 'ADVERTISING', 'COPYRIGHT', 'OTHER')),
    ADD CONSTRAINT ck_restaurant_record_photos_block_memo CHECK (block_reason <> 'OTHER' OR block_memo IS NOT NULL);

-- 메뉴 사진은 메뉴 행에 함께 있습니다. 사진을 바꾸면 새 메뉴 행이 되므로(PlaceRecordContentWriter) 행을 만든 시각이 사진을 올린 시각입니다.
ALTER TABLE restaurant_record_menus
    ADD COLUMN photo_reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN photo_blocked_at TIMESTAMPTZ,
    ADD COLUMN photo_blocked_by UUID,
    ADD COLUMN photo_block_reason VARCHAR(20),
    ADD COLUMN photo_block_memo VARCHAR(300),
    ADD CONSTRAINT ck_restaurant_record_menus_photo_block
        CHECK ((photo_blocked_at IS NULL) = (photo_blocked_by IS NULL)
            AND (photo_blocked_at IS NULL) = (photo_block_reason IS NULL)),
    ADD CONSTRAINT ck_restaurant_record_menus_photo_block_reason
        CHECK (photo_block_reason IN ('ILLEGAL', 'ADVERTISING', 'COPYRIGHT', 'OTHER')),
    ADD CONSTRAINT ck_restaurant_record_menus_photo_block_memo
        CHECK (photo_block_reason <> 'OTHER' OR photo_block_memo IS NOT NULL);

-- 이미 있던 메뉴 사진은 기록을 남긴 시각에 올린 것으로 봅니다.
UPDATE restaurant_record_menus m SET photo_reg_dt = r.reg_dt FROM restaurant_records r WHERE r.record_id = m.record_id;

-- 관리자 "가린 사진" 목록(가린 시각 최신순)
CREATE INDEX idx_restaurant_record_photos_blocked
    ON restaurant_record_photos (blocked_at DESC, photo_id) WHERE blocked_at IS NOT NULL;
CREATE INDEX idx_restaurant_record_menus_photo_blocked
    ON restaurant_record_menus (photo_blocked_at DESC, menu_id) WHERE photo_blocked_at IS NOT NULL;

COMMENT ON COLUMN restaurant_record_photos.blocked_at IS '관리자가 사진을 가린 시각. 가리면 사진 주소가 "가려진 사진" 이미지를 돌려준다.';
COMMENT ON COLUMN restaurant_record_photos.blocked_by IS '사진을 가린 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN restaurant_record_photos.block_reason IS
    '가린 이유: ILLEGAL(불법·음란), ADVERTISING(광고·홍보), COPYRIGHT(남의 사진·저작권), OTHER(기타, 메모 필수).';
COMMENT ON COLUMN restaurant_record_photos.block_memo IS '관리자가 남긴 메모(300자까지). 사용자에게는 보이지 않는다.';
COMMENT ON COLUMN restaurant_record_menus.photo_reg_dt IS '메뉴 사진을 올린 시각. 관리자 새 사진 목록의 순서에 쓴다.';
COMMENT ON COLUMN restaurant_record_menus.photo_blocked_at IS '관리자가 메뉴 사진을 가린 시각. 가리면 사진 주소가 "가려진 사진" 이미지를 돌려준다.';
COMMENT ON COLUMN restaurant_record_menus.photo_blocked_by IS '메뉴 사진을 가린 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN restaurant_record_menus.photo_block_reason IS
    '가린 이유: ILLEGAL(불법·음란), ADVERTISING(광고·홍보), COPYRIGHT(남의 사진·저작권), OTHER(기타, 메모 필수).';
COMMENT ON COLUMN restaurant_record_menus.photo_block_memo IS '관리자가 남긴 메모(300자까지). 사용자에게는 보이지 않는다.';

-- 관리자가 이 DB의 데이터를 바꾼 기록(누가·언제·무엇을·왜). 화면의 "처리 끝" 목록은 각 데이터의 처리 칸을 보고, 이 표는 되돌린 일까지 남긴다.
CREATE TABLE admin_action_logs (
    log_id UUID PRIMARY KEY,
    admin_id UUID NOT NULL,
    action_cd VARCHAR(30) NOT NULL,
    target_type VARCHAR(20) NOT NULL,
    target_id UUID NOT NULL,
    reason VARCHAR(30),
    memo VARCHAR(500),
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_admin_action_logs_target ON admin_action_logs (target_type, target_id, reg_dt DESC);

COMMENT ON TABLE admin_action_logs IS '다공 관리자(dagong-admin)가 장소 데이터를 바꾼 기록.';
COMMENT ON COLUMN admin_action_logs.log_id IS '기록 UUID.';
COMMENT ON COLUMN admin_action_logs.admin_id IS '처리한 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN admin_action_logs.action_cd IS '한 일: PHOTO_BLOCK(사진 가림), PHOTO_UNBLOCK(가림 되돌림) 등.';
COMMENT ON COLUMN admin_action_logs.target_type IS '대상 종류: RECORD(기록 사진), MENU(메뉴 사진) 등.';
COMMENT ON COLUMN admin_action_logs.target_id IS '대상 UUID(사진 ID, 메뉴 ID 등).';
COMMENT ON COLUMN admin_action_logs.reason IS '처리 이유 코드(사진 가림이면 block_reason과 같은 값).';
COMMENT ON COLUMN admin_action_logs.memo IS '관리자가 남긴 메모.';
COMMENT ON COLUMN admin_action_logs.reg_dt IS '처리한 시각.';
