-- 코드에 박혀 있던 운영 기준을 관리자 "운영 설정"으로 옮깁니다(2026-12-29 사용자 결정). 처음 값은 그동안 코드에 있던 값이라 동작은
-- 그대로이고, 뜻·범위는 서버 OperationSetting에 있습니다.
INSERT INTO operation_settings (setting_key, setting_value) VALUES
    -- 불법·음란 사진은 확인 전 신고를 낸 사람이 이만큼이면 관리자 확인 목록에 올림(ReportThresholds)
    ('REPORT_ILLEGAL_PHOTO_REPORTERS', '1'),
    -- 공개 기록 가운데 카페·디저트 가게가 이 비율(%)을 넘으면 카페·디저트 맛객(TasterQuery)
    ('TASTER_CAFE_PERCENT', '50'),
    -- 최근 본 곳을 남기는 날 수와 한 사람당 수(장소 모듈 RecentPlaceService·MyPlaceService)
    ('RECENT_PLACE_KEEP_DAYS', '15'),
    ('RECENT_PLACE_MAX', '30'),
    -- 앱을 쓴 날 기록(user_daily_activity)을 들고 있는 날 수(UserActivityRecorder)
    ('ACTIVITY_KEEP_DAYS', '90'),
    -- 관리자 "사용자 현황"의 지금 쓰는 사람(최근 몇 분)과 새 가입 막대 수(UserAdministration)
    ('STATS_ACTIVE_NOW_MINUTES', '5'),
    ('STATS_SIGNUP_DAYS', '14');

COMMENT ON TABLE operation_settings IS
    '운영 기준 숫자(신고·가림·이의 신청·피하고 싶은 조건·맛객 신뢰·맛객 분야·알림 보관·최근 본 곳 보관·앱 사용 기록 보관·사용자 현황 기준)와 '
    '약관에 들어가는 운영자 정보. 열쇠의 뜻·허용 범위는 서버 OperationSetting이 정한다. 다공 관리자 "운영 설정"에서 고치고, 약관 본문의 '
    '{{…}} 자리에 그대로 들어간다.';

-- 숫자로 적어 둔 설명을 운영 설정 이름으로 고칩니다.
COMMENT ON TABLE user_daily_activity IS
    '맛객이 맛다공을 쓴 날(한국 날짜)과 그날 처음 쓴 시각. 운영 설정 ACTIVITY_KEEP_DAYS(처음 90일)만큼 보관하고 매일 새벽에 지난 날을 지운다.';
COMMENT ON COLUMN taster_moderations.review_requested_at IS
    '관리자 확인 목록에 오른 시각. 확인 전 신고가 있고 남은 신고(확인 전 + 신고 맞음)를 낸 사람이 운영 설정 REPORT_REVIEW_REPORTERS '
    '이상이거나 확인 전 불법·음란 사진 신고를 낸 사람이 REPORT_ILLEGAL_PHOTO_REPORTERS(처음 1명) 이상이면 채우고, 확인 전 신고를 모두 '
    '처리하면 비운다(ReportThresholds).';
