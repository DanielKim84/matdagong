-- 다공 관리자 "맛객 신고"·"이의 신청"(2026-12-16 결정).
-- 신고는 관리자가 "신고 맞음"으로 남기면(ACTIONED) 계속 세고, "문제 없음"이나 이의 신청에서 지우면(DISMISSED) 빼고 셉니다.
-- 남은 신고(확인 전 + 신고 맞음)를 낸 사람이 5명 아래가 되면 가림이 저절로 풀립니다(ReportThresholds).

ALTER TABLE taster_reports
    ADD COLUMN handled_at TIMESTAMPTZ,
    ADD COLUMN handled_by UUID,
    ADD COLUMN appeal_id UUID;

-- 처리한 신고만 처리 시각·관리자가 있습니다. 한 번의 처리로 바꾼 신고는 같은 시각이라 "처리 끝" 목록이 한 줄로 묶습니다.
ALTER TABLE taster_reports
    ADD CONSTRAINT ck_taster_reports_handled
        CHECK ((status = 'PENDING') = (handled_at IS NULL) AND (handled_at IS NULL) = (handled_by IS NULL)),
    ADD CONSTRAINT ck_taster_reports_appeal CHECK (appeal_id IS NULL OR status <> 'PENDING');

-- 남은 신고 세기(자동 가림 기준)와 "처리 끝" 목록(맛객 신고 화면에서 처리한 것만)입니다.
CREATE INDEX idx_taster_reports_target_valid
    ON taster_reports (target_account_id) WHERE status IN ('PENDING', 'ACTIONED');
CREATE INDEX idx_taster_reports_handled
    ON taster_reports (handled_at DESC, target_account_id) WHERE handled_at IS NOT NULL AND appeal_id IS NULL;

COMMENT ON COLUMN taster_reports.status IS
    '확인 상태: PENDING(확인 전), ACTIONED(신고 맞음, 계속 셈), DISMISSED(문제 없음·이의 신청으로 지움, 세지 않음).';
COMMENT ON COLUMN taster_reports.handled_at IS '관리자가 처리한 시각. 한 번에 처리한 신고는 같은 시각이다.';
COMMENT ON COLUMN taster_reports.handled_by IS '처리한 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN taster_reports.appeal_id IS '이의 신청을 처리하면서 바꿨으면 그 신청 UUID. 맛객 신고 화면에서 처리했으면 비어 있다.';
COMMENT ON COLUMN taster_moderations.review_requested_at IS
    '관리자 확인 목록에 오른 시각. 확인 전 신고가 있고 남은 신고가 3명 이상이거나 확인 전 불법·음란 사진 신고가 있으면 채우고, 확인 전 신고를 모두 처리하면 비운다.';
COMMENT ON COLUMN taster_moderations.hidden_at IS
    '자동으로 가린 시각. 남은 신고(확인 전 + 신고 맞음)를 낸 사람이 5명 이상이면 채우고, 5명 아래가 되면 비운다. 가려진 동안 다른 맛객에게 프로필·기록·사진을 보이지 않으며 새 기록을 막는다.';

-- 신고로 가려진 맛객이 보낸 이의 신청과 관리자 답변
CREATE TABLE taster_appeals (
    appeal_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    message VARCHAR(300) NOT NULL,
    appeal_st VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    reply VARCHAR(500),
    removed_reports INTEGER,
    handled_at TIMESTAMPTZ,
    handled_by UUID,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_taster_appeals_message CHECK (btrim(message) <> ''),
    CONSTRAINT ck_taster_appeals_st CHECK (appeal_st IN ('PENDING', 'REJECTED', 'ACCEPTED')),
    CONSTRAINT ck_taster_appeals_handled CHECK (
        (appeal_st = 'PENDING') = (handled_at IS NULL)
        AND (handled_at IS NULL) = (handled_by IS NULL)
        AND (handled_at IS NULL) = (reply IS NULL)
        AND (handled_at IS NULL) = (removed_reports IS NULL)
    ),
    CONSTRAINT ck_taster_appeals_reply CHECK (reply IS NULL OR btrim(reply) <> ''),
    CONSTRAINT ck_taster_appeals_removed CHECK (
        removed_reports IS NULL OR (appeal_st = 'ACCEPTED') = (removed_reports > 0)
    )
);

ALTER TABLE taster_reports
    ADD CONSTRAINT fk_taster_reports_appeal
        FOREIGN KEY (appeal_id) REFERENCES taster_appeals (appeal_id) ON DELETE SET NULL;

-- 확인 전 신청은 맛객마다 하나, 처리 끝 목록은 처리한 순서
CREATE UNIQUE INDEX uk_taster_appeals_pending ON taster_appeals (account_id) WHERE appeal_st = 'PENDING';
CREATE INDEX idx_taster_appeals_account ON taster_appeals (account_id, reg_dt DESC);
CREATE INDEX idx_taster_appeals_open ON taster_appeals (reg_dt, appeal_id) WHERE appeal_st = 'PENDING';
CREATE INDEX idx_taster_appeals_handled ON taster_appeals (handled_at DESC, appeal_id) WHERE handled_at IS NOT NULL;

COMMENT ON TABLE taster_appeals IS
    '신고로 가려진 맛객의 이의 신청. 가려진 동안 한 번에 하나만 받고, 처리한 뒤 15일이 지나야 다시 받는다(TasterAppealService).';
COMMENT ON COLUMN taster_appeals.appeal_id IS '이의 신청 UUID.';
COMMENT ON COLUMN taster_appeals.account_id IS '신청한 맛객의 공통 계정 UUID. 프로필을 지우면(탈퇴) 함께 지운다.';
COMMENT ON COLUMN taster_appeals.message IS '맛객이 쓴 이의 신청 내용(300자까지).';
COMMENT ON COLUMN taster_appeals.appeal_st IS
    '처리 상태: PENDING(확인 전), REJECTED(받아들이지 않음, 신고는 그대로), ACCEPTED(고른 신고를 지움).';
COMMENT ON COLUMN taster_appeals.reply IS '관리자 답변. 앱 알림과 나 탭 안내로 맛객에게 보인다.';
COMMENT ON COLUMN taster_appeals.removed_reports IS '이 신청으로 지운 신고 수. 받아들이지 않았으면 0.';
COMMENT ON COLUMN taster_appeals.handled_at IS '관리자가 처리한 시각.';
COMMENT ON COLUMN taster_appeals.handled_by IS '처리한 관리자의 공통 계정 UUID.';
COMMENT ON COLUMN taster_appeals.reg_dt IS '신청한 시각.';
