-- 다공 관리자(dagong-admin)에서 프로필·배경 사진을 가리고(2026-12-16), 새 사진을 어디까지 봤는지와 처리 기록을 남깁니다.
-- 가린 사진은 사진 주소가 원본 대신 "가려진 사진" 이미지를 돌려줍니다(ProfileImageService, ImageResponses).

-- 프로필 사진은 프로필 행에 함께 있습니다. 사진을 바꾸거나 지우면 올린 시각을 새로 쓰고 가림 칸을 비웁니다(ProfileImageService).
ALTER TABLE user_profiles
    ADD COLUMN profile_img_reg_dt TIMESTAMPTZ,
    ADD COLUMN profile_img_blocked_at TIMESTAMPTZ,
    ADD COLUMN profile_img_blocked_by UUID,
    ADD COLUMN profile_img_block_reason VARCHAR(20),
    ADD COLUMN profile_img_block_memo VARCHAR(300);

-- 이미 있던 프로필 사진은 프로필을 마지막으로 바꾼 시각에 올린 것으로 봅니다.
UPDATE user_profiles SET profile_img_reg_dt = upd_dt WHERE profile_img_id IS NOT NULL;

ALTER TABLE user_profiles
    ADD CONSTRAINT ck_user_profiles_img_reg_dt CHECK ((profile_img_id IS NULL) = (profile_img_reg_dt IS NULL)),
    ADD CONSTRAINT ck_user_profiles_img_block
        CHECK ((profile_img_blocked_at IS NULL) = (profile_img_blocked_by IS NULL)
            AND (profile_img_blocked_at IS NULL) = (profile_img_block_reason IS NULL)
            AND (profile_img_blocked_at IS NULL OR profile_img_id IS NOT NULL)),
    ADD CONSTRAINT ck_user_profiles_img_block_reason
        CHECK (profile_img_block_reason IN ('ILLEGAL', 'ADVERTISING', 'COPYRIGHT', 'OTHER')),
    ADD CONSTRAINT ck_user_profiles_img_block_memo
        CHECK (profile_img_block_reason <> 'OTHER' OR profile_img_block_memo IS NOT NULL);

ALTER TABLE user_profile_cover_photos
    ADD COLUMN blocked_at TIMESTAMPTZ,
    ADD COLUMN blocked_by UUID,
    ADD COLUMN block_reason VARCHAR(20),
    ADD COLUMN block_memo VARCHAR(300),
    ADD CONSTRAINT ck_user_profile_cover_photos_block
        CHECK ((blocked_at IS NULL) = (blocked_by IS NULL) AND (blocked_at IS NULL) = (block_reason IS NULL)),
    ADD CONSTRAINT ck_user_profile_cover_photos_block_reason
        CHECK (block_reason IN ('ILLEGAL', 'ADVERTISING', 'COPYRIGHT', 'OTHER')),
    ADD CONSTRAINT ck_user_profile_cover_photos_block_memo CHECK (block_reason <> 'OTHER' OR block_memo IS NOT NULL);

-- 관리자 새 사진 목록(올린 시각 순)과 가린 사진 목록(가린 시각 최신순)
CREATE INDEX idx_user_profiles_img_reg ON user_profiles (profile_img_reg_dt, account_id) WHERE profile_img_id IS NOT NULL;
CREATE INDEX idx_user_profiles_img_blocked
    ON user_profiles (profile_img_blocked_at DESC, account_id) WHERE profile_img_blocked_at IS NOT NULL;
CREATE INDEX idx_user_profile_cover_photos_reg ON user_profile_cover_photos (reg_dt, photo_id);
CREATE INDEX idx_user_profile_cover_photos_blocked
    ON user_profile_cover_photos (blocked_at DESC, photo_id) WHERE blocked_at IS NOT NULL;

COMMENT ON COLUMN user_profiles.profile_img_reg_dt IS '프로필 사진을 올린 시각. 관리자 새 사진 목록의 순서에 쓴다.';
COMMENT ON COLUMN user_profiles.profile_img_blocked_at IS
    '관리자가 프로필 사진을 가린 시각. 가리면 사진 주소가 "가려진 사진" 이미지를 돌려주고, 사진을 바꾸면 비운다.';
COMMENT ON COLUMN user_profiles.profile_img_blocked_by IS '프로필 사진을 가린 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN user_profiles.profile_img_block_reason IS
    '가린 이유: ILLEGAL(불법·음란), ADVERTISING(광고·홍보), COPYRIGHT(남의 사진·저작권), OTHER(기타, 메모 필수).';
COMMENT ON COLUMN user_profiles.profile_img_block_memo IS '관리자가 남긴 메모(300자까지). 사용자에게는 보이지 않는다.';
COMMENT ON COLUMN user_profile_cover_photos.blocked_at IS '관리자가 배경 사진을 가린 시각. 가리면 사진 주소가 "가려진 사진" 이미지를 돌려준다.';
COMMENT ON COLUMN user_profile_cover_photos.blocked_by IS '배경 사진을 가린 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN user_profile_cover_photos.block_reason IS
    '가린 이유: ILLEGAL(불법·음란), ADVERTISING(광고·홍보), COPYRIGHT(남의 사진·저작권), OTHER(기타, 메모 필수).';
COMMENT ON COLUMN user_profile_cover_photos.block_memo IS '관리자가 남긴 메모(300자까지). 사용자에게는 보이지 않는다.';

-- 관리자 목록을 어디까지 봤는지("여기까지 다 봤어요"). 그 뒤에 올라온 것만 "새 사진"으로 셉니다.
CREATE TABLE admin_review_marks (
    queue_cd VARCHAR(20) PRIMARY KEY,
    seen_at TIMESTAMPTZ NOT NULL,
    seen_kind VARCHAR(10) NOT NULL,
    seen_id UUID NOT NULL,
    admin_id UUID NOT NULL,
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_admin_review_marks_queue CHECK (queue_cd IN ('PHOTOS'))
);

COMMENT ON TABLE admin_review_marks IS '다공 관리자 목록을 어디까지 봤는지. 관리자가 같이 쓰는 표시라 목록마다 한 행이다.';
COMMENT ON COLUMN admin_review_marks.queue_cd IS '목록: PHOTOS(새 사진, 장소 DB 기록·메뉴 사진까지 함께 센다).';
COMMENT ON COLUMN admin_review_marks.seen_at IS '마지막으로 본 사진을 올린(공개된) 시각.';
COMMENT ON COLUMN admin_review_marks.seen_kind IS '마지막으로 본 사진 종류(AVATAR, COVER, MENU, RECORD). 같은 시각끼리의 순서에 쓴다.';
COMMENT ON COLUMN admin_review_marks.seen_id IS '마지막으로 본 사진 ID. 같은 시각·종류끼리의 순서에 쓴다.';
COMMENT ON COLUMN admin_review_marks.admin_id IS '"여기까지 다 봤어요"를 누른 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN admin_review_marks.upd_dt IS '마지막으로 누른 시각.';

-- 관리자가 이 DB의 데이터를 바꾼 기록(누가·언제·무엇을·왜). 장소 DB에도 같은 모양의 표가 있습니다.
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

COMMENT ON TABLE admin_action_logs IS '다공 관리자(dagong-admin)가 커뮤니티 데이터를 바꾼 기록.';
COMMENT ON COLUMN admin_action_logs.log_id IS '기록 UUID.';
COMMENT ON COLUMN admin_action_logs.admin_id IS '처리한 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN admin_action_logs.action_cd IS '한 일: PHOTO_BLOCK(사진 가림), PHOTO_UNBLOCK(가림 되돌림), PHOTOS_SEEN(여기까지 다 봄) 등.';
COMMENT ON COLUMN admin_action_logs.target_type IS '대상 종류: AVATAR(프로필 사진), COVER(배경 사진), MENU·RECORD(장소 DB 사진을 본 표시) 등.';
COMMENT ON COLUMN admin_action_logs.target_id IS '대상 UUID(프로필 사진은 사진 번호 profile_img_id, 배경 사진은 사진 ID 등).';
COMMENT ON COLUMN admin_action_logs.reason IS '처리 이유 코드(사진 가림이면 block_reason과 같은 값).';
COMMENT ON COLUMN admin_action_logs.memo IS '관리자가 남긴 메모.';
COMMENT ON COLUMN admin_action_logs.reg_dt IS '처리한 시각.';
