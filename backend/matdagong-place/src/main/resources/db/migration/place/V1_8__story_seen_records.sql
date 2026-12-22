-- 피드 스토리 줄을 서버가 순서대로 20명씩 나눠 보내기(2026-12-22, 목록 서버 나눠 받기 마지막 묶음).
-- 그동안은 화면이 구독한 맛객 ID를 모두(최대 1000개) 요청 본문에 담아 그 맛객들의 스토리 재료를 한 번에 받고, "이미 본 기록"을 브라우저
-- 저장소(localStorage)에 두어 안 본 새 기록이 있는 맛객을 앞에 세웠습니다. 이제 장소 모듈 PlaceBrowseService.stories가 구독 맛객을
-- 직접 구해(TasterDirectory.subscriptions) 안 본 새 기록이 있는 맛객 먼저 줄 세워 나눠 보내므로, 어느 기록을 봤는지 서버가 알아야 합니다.
-- "안 본 새 기록"은 최근 shared/app-rules.json story.windowDays(14일) 안의 기록만 따지므로, 그보다 오래된 기록의 줄은 본 기록을 남길 때
-- 지웁니다(PlaceBrowseService.markStorySeen). 기록이 지워지면 함께 지워지고, 탈퇴하면 AccountDataService가 지웁니다.

CREATE TABLE story_seen_records (
    account_id UUID NOT NULL,
    record_id UUID NOT NULL REFERENCES restaurant_records(record_id) ON DELETE CASCADE,
    seen_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, record_id)
);

-- 기록을 지울 때 함께 지울 줄을 찾습니다(ON DELETE CASCADE).
CREATE INDEX idx_story_seen_records_record ON story_seen_records(record_id);

COMMENT ON TABLE story_seen_records IS
    '피드 스토리에서 본 다른 맛객의 기록(보는 사람·기록마다 한 줄). 스토리 줄이 안 본 새 기록이 있는 맛객을 앞에 세우고 링을 코랄로 '
    '켜는 재료다(PlaceBrowseService.stories). 최근 story.windowDays일 안의 공개 기록만 남기고, 그보다 오래된 줄은 본 기록을 남길 때 지운다.';
COMMENT ON COLUMN story_seen_records.account_id IS '스토리를 본 계정 UUID(커뮤니티 DB user_profiles.account_id, DB 사이 FK 없음).';
COMMENT ON COLUMN story_seen_records.record_id IS '본 기록(restaurant_records). 기록을 지우면 함께 지워진다.';
COMMENT ON COLUMN story_seen_records.seen_dt IS '처음 본 시각.';
