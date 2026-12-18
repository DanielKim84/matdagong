-- 정보 제보 넓히기(2026-12-18): 이전 · 메뉴 · 가격 제보.
-- 이전은 다른 기본 정보처럼 관리자 "가게 제보"로 가고, 메뉴·가격은 맛객 본인의 기록이라 관리자를 거치지 않고 그 맛객에게 알립니다.

ALTER TABLE place_reports ADD COLUMN record_id UUID;
ALTER TABLE place_reports
    ADD CONSTRAINT fk_place_reports_record FOREIGN KEY (record_id) REFERENCES restaurant_records(record_id) ON DELETE SET NULL;

ALTER TABLE place_reports DROP CONSTRAINT ck_place_reports_reason;
ALTER TABLE place_reports ADD CONSTRAINT ck_place_reports_reason CHECK (reason IN (
    'CLOSED', 'MOVED', 'WRONG_NAME', 'WRONG_ADDRESS', 'WRONG_PHONE', 'WRONG_LOCATION', 'MENU_CHANGED', 'WRONG_PRICE', 'OTHER'));

ALTER TABLE place_reports DROP CONSTRAINT ck_place_reports_status;
ALTER TABLE place_reports ADD CONSTRAINT ck_place_reports_status CHECK (status IN ('RECEIVED', 'APPLIED', 'REJECTED', 'FORWARDED'));

-- 메뉴·가격 제보만 맛객에게 전달(FORWARDED)합니다. 기록이 지워지면 record_id는 비지만 제보 행은 남습니다.
ALTER TABLE place_reports ADD CONSTRAINT ck_place_reports_forwarded
    CHECK ((reason IN ('MENU_CHANGED', 'WRONG_PRICE')) = (status = 'FORWARDED'));

-- 같은 사람이 같은 기록을 같은 이유로 거듭 제보하면 한 건으로 봅니다.
CREATE UNIQUE INDEX uk_place_reports_forwarded ON place_reports (account_id, record_id, reason) WHERE status = 'FORWARDED';
CREATE INDEX idx_place_reports_record ON place_reports (record_id) WHERE record_id IS NOT NULL;

COMMENT ON TABLE place_reports IS
    '맛집 정보 제보. 기본 정보(폐업·이전·이름·주소·전화·위치·기타)는 다공 관리자 "가게 제보"가 처리하고, '
    '메뉴·가격은 그 기록을 남긴 맛객에게 알림으로 전달한다.';
COMMENT ON COLUMN place_reports.reason IS
    '제보 이유: CLOSED(폐업), MOVED(이전), WRONG_NAME(가게 이름), WRONG_ADDRESS(주소), WRONG_PHONE(전화번호), '
    'WRONG_LOCATION(지도 위치), MENU_CHANGED(메뉴가 없어졌거나 바뀜), WRONG_PRICE(가격), OTHER(기타).';
COMMENT ON COLUMN place_reports.status IS
    '확인 상태: RECEIVED(접수), APPLIED(반영), REJECTED(반영 안 함), FORWARDED(메뉴·가격 제보를 맛객에게 전달함, 관리자 처리 없음).';
COMMENT ON COLUMN place_reports.record_id IS
    '메뉴·가격 제보가 가리키는 맛객 기록(제보할 때 맛집 상세에 보이던 대표 메뉴의 기록). 기본 정보 제보는 비어 있고, 기록이 지워지면 비운다.';
COMMENT ON COLUMN place_reports.memo IS '사용자가 덧붙인 설명. 기타(OTHER)일 때는 꼭 받는다. 메뉴·가격 제보의 설명은 맛객에게 보내지 않고 관리자만 본다.';
