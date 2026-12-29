-- 맛객 차단(2026-12-29 사용자 결정): 보기 싫은 맛객을 내 화면에서 빼고 서로의 구독을 끊습니다. 차단한 사람에게만 적용돼,
-- 그 사람의 발견·피드·맛객 탭·맛집 상세에서 차단당한 맛객과 그 기록이 빠집니다(장소 모듈은 TasterDirectory.blockedTasters로 읽음).
-- 차단당한 맛객은 차단한 사람을 다시 구독하지 못합니다. 신고로 모두에게 가려지는 것(taster_moderations)과는 따로입니다.
CREATE TABLE taster_blocks (
    blocker_account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    blocked_account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_taster_blocks PRIMARY KEY (blocker_account_id, blocked_account_id),
    CONSTRAINT ck_taster_blocks_not_self CHECK (blocker_account_id <> blocked_account_id)
);

-- 설정 "차단한 맛객" 목록: 최근에 차단한 맛객부터 20명씩 이어 받습니다.
CREATE INDEX idx_taster_blocks_blocker_paging ON taster_blocks (blocker_account_id, reg_dt DESC, blocked_account_id DESC);
-- 차단당한 맛객이 탈퇴해 프로필이 지워질 때(CASCADE) 그 맛객을 차단한 줄을 찾습니다.
CREATE INDEX idx_taster_blocks_blocked ON taster_blocks (blocked_account_id);

COMMENT ON TABLE taster_blocks IS '맛객 차단. 차단한 사람의 화면에서만 차단당한 맛객과 그 기록을 빼고, 둘 사이 구독을 막는다.';
COMMENT ON COLUMN taster_blocks.blocker_account_id IS '차단한 사람의 공통 계정 ID. 프로필을 지우면(탈퇴) 함께 지운다.';
COMMENT ON COLUMN taster_blocks.blocked_account_id IS '차단당한 맛객의 공통 계정 ID. 프로필을 지우면(탈퇴) 함께 지운다.';
COMMENT ON COLUMN taster_blocks.reg_dt IS '차단한 시각. 차단한 맛객 목록의 순서(최근 것부터).';
