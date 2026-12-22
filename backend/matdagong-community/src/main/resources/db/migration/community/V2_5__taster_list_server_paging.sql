-- 맛객 탭 목록을 서버가 조건대로 골라 20명씩 나눠 주기(2026-12-18 점검 1·5·8·14번).

-- 1) 맛객마다의 공개 기록 수·카페 수입니다. 기록은 장소 DB에 있어 맛객 목록 SQL이 직접 셀 수 없으므로, 장소 모듈이 기록을 남기고·고치고·
--    공개 범위를 바꾸고·지운 뒤 그 맛객 한 명의 수를 다시 세어 적어 두고(TasterDirectory.saveRecordCounts), 서버를 켤 때와 매일 새벽에
--    모두 다시 세어 맞춥니다(replaceRecordCounts). 처음 값도 서버를 켤 때 채웁니다(DB가 달라 이 파일에서 채울 수 없음).
CREATE TABLE taster_record_stats (
    account_id UUID PRIMARY KEY REFERENCES user_profiles(account_id) ON DELETE CASCADE,
    public_record_count INTEGER NOT NULL,
    public_cafe_count INTEGER NOT NULL,
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_taster_record_stats_counts
        CHECK (public_record_count > 0 AND public_cafe_count BETWEEN 0 AND public_record_count)
);

COMMENT ON TABLE taster_record_stats IS
    '맛객 탭 목록의 공개 기록 수 집계(장소 DB에서 센 값을 옮겨 둠). 공개 기록이 있는 맛객만 줄이 있고, 이 줄이 있어야 맛객 탭 둘러보기·'
    '검색에 나온다. 기록이 바뀔 때 그 맛객만, 서버를 켤 때와 매일 새벽에는 모두 다시 센다(장소 모듈 TasterRecordCounts).';
COMMENT ON COLUMN taster_record_stats.account_id IS '맛객 계정 UUID. 탈퇴해 프로필이 지워지면 함께 지운다.';
COMMENT ON COLUMN taster_record_stats.public_record_count IS '공개 기록 수(계정마다 가게 하나에 기록 하나라 곧 가게 수). "기록 N곳".';
COMMENT ON COLUMN taster_record_stats.public_cafe_count IS
    '그중 카페·디저트 가게 기록 수(가게 분류에 shared/app-rules.json place.cafeCategoryWords 낱말이 든 곳). 맛객 분야를 정한다.';
COMMENT ON COLUMN taster_record_stats.upd_dt IS '마지막으로 다시 센 시각.';

-- 2) 맛객 신뢰 기준을 관리자 "운영 설정"으로 옮깁니다(점검 14번 사용자 결정). 처음 값은 그동안 코드에 있던 값입니다.
INSERT INTO operation_settings (setting_key, setting_value) VALUES
    ('TRUST_EXPERIENCE_WEIGHT', '50'),
    ('TRUST_TAG_WEIGHT', '30'),
    ('TRUST_TASTE_WEIGHT', '20'),
    ('TRUST_MIN_SHARED_PLACES', '5'),
    ('TRUST_TRUSTED_PERCENT', '80'),
    ('TRUST_DIFFERENT_PERCENT', '10');

COMMENT ON TABLE operation_settings IS
    '운영 기준 숫자(신고·가림·이의 신청·피하고 싶은 조건·맛객 신뢰·알림 보관)와 약관에 들어가는 운영자 정보. 열쇠의 뜻·허용 범위는 서버 '
    'OperationSetting이 정한다. 다공 관리자 "운영 설정"에서 고치고, 약관 본문의 {{…}} 자리에 그대로 들어간다.';

-- 3) 취향 % 계산이 커뮤니티 TasterQuery SQL로 옮겨 가 설명의 클래스 이름을 고칩니다(TasteMatch를 지움).
COMMENT ON TABLE user_profile_tags IS
    '맛객의 취향 태그(매장 이용 VISIT을 뺀 분류, 분류별 한도 안). 맛객 프로필에 공개되고 내 맛객 취향 %(TasterQuery) 계산에도 쓴다.';
