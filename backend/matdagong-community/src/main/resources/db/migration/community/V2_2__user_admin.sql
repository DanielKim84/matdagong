-- 관리자 "사용자 관리"·"사용자 현황"(2026-12-18).

-- 관리자가 막은 맛객: 공통 로그인(dagong-auth)이 로그인을 막고, 맛다공은 이 시각이 있으면 신고로 가려진 맛객처럼
-- 다른 사람에게 프로필·기록을 보이지 않습니다(ProfileQueries.hiddenFromOthers, TasterReportService.hiddenTasters).
ALTER TABLE taster_moderations ADD COLUMN blocked_at TIMESTAMPTZ;
CREATE INDEX idx_taster_moderations_blocked ON taster_moderations (account_id) WHERE blocked_at IS NOT NULL;
COMMENT ON COLUMN taster_moderations.blocked_at IS
    '관리자가 사용자 관리에서 계정을 막은 시각(맛다공만·다공 전체 모두). 풀면 NULL. 막은 범위·이유는 관리 기록(USER_BLOCK)에 남긴다.';

-- 사용자 현황 숫자: 맛객이 앱을 마지막으로 쓴 시각과 기기 종류입니다. 서버가 요청마다 쓰지 않고 한 사람당 1분에 한 번만 씁니다
-- (UserActivityRecorder). 가입한 맛객만 남기고 탈퇴하면 함께 지웁니다.
CREATE TABLE user_activity (
    account_id UUID PRIMARY KEY REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    last_seen_at TIMESTAMPTZ NOT NULL,
    device_kind VARCHAR(10) NOT NULL,
    CONSTRAINT ck_user_activity_device CHECK (device_kind IN ('ANDROID', 'IOS', 'PC'))
);
CREATE INDEX idx_user_activity_last_seen ON user_activity (last_seen_at);
COMMENT ON TABLE user_activity IS '맛객이 맛다공을 마지막으로 쓴 시각과 기기(관리자 사용자 현황·사용자 관리).';
COMMENT ON COLUMN user_activity.account_id IS '맛객 공통 계정 UUID.';
COMMENT ON COLUMN user_activity.last_seen_at IS '마지막으로 앱을 쓴 시각(1분 단위로 갱신).';
COMMENT ON COLUMN user_activity.device_kind IS '마지막으로 쓴 기기: ANDROID, IOS(아이폰·아이패드), PC(그 밖의 브라우저).';

-- 날마다 처음 쓴 시각입니다. "오늘 쓴 사람"과 "어제 같은 시각보다"를 셉니다. 90일이 지나면 지웁니다.
CREATE TABLE user_daily_activity (
    activity_day DATE NOT NULL,
    account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    first_seen_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (activity_day, account_id)
);
CREATE INDEX idx_user_daily_activity_account ON user_daily_activity (account_id);
COMMENT ON TABLE user_daily_activity IS '맛객이 맛다공을 쓴 날(한국 날짜)과 그날 처음 쓴 시각. 90일 보관.';
COMMENT ON COLUMN user_daily_activity.activity_day IS '쓴 날(한국 시간 기준).';
COMMENT ON COLUMN user_daily_activity.account_id IS '맛객 공통 계정 UUID.';
COMMENT ON COLUMN user_daily_activity.first_seen_at IS '그날 처음 쓴 시각.';

COMMENT ON COLUMN admin_action_logs.target_type IS
    '대상 종류: AVATAR(프로필 사진), COVER(배경 사진), MENU·RECORD(장소 DB 사진을 본 표시), TASTER(맛객 신고 처리·계정 막기 USER_BLOCK·USER_UNBLOCK), APPEAL, TAG_REQUEST, TAG, SETTING(운영 설정), PLAN(구독 상품), POLICY(약관), TAG_GROUP(분류 한도) 등.';
