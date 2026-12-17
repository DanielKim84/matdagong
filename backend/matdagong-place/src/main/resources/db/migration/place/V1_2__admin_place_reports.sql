-- 다공 관리자 "가게 제보"(dagong-admin)를 위한 변경입니다.

-- 관리자가 고친 가게와 폐업한 가게
ALTER TABLE restaurant_places ADD COLUMN admin_edited_at TIMESTAMPTZ;
ALTER TABLE restaurant_places ADD COLUMN closed_at TIMESTAMPTZ;

COMMENT ON COLUMN restaurant_places.place_name IS
    '가게 이름. 카카오에서 확인한 값일 때만 갱신하고, 관리자가 고친 뒤(admin_edited_at)에는 관리자 값만 쓴다.';
COMMENT ON COLUMN restaurant_places.address IS
    '대표 주소(도로명 주소가 있으면 도로명, 없으면 지번). 관리자가 주소를 고치면 그 주소로 위치(위도·경도)를 다시 찾는다.';
COMMENT ON COLUMN restaurant_places.admin_edited_at IS
    '다공 관리자가 가게 제보로 기본 정보를 고친 시각. 이 값이 있으면 기록 저장 때 카카오 값으로 이름·주소·전화·위치를 덮어쓰지 않는다.';
COMMENT ON COLUMN restaurant_places.closed_at IS
    '관리자가 폐업으로 표시한 시각(NULL이면 영업 중). 폐업한 가게는 발견 지도·검색에서 빠지고, 상세와 내 기록에는 폐업 표시와 함께 남는다.';

-- 제보 처리 결과
ALTER TABLE place_reports ADD COLUMN handled_by UUID;
ALTER TABLE place_reports ADD COLUMN handled_at TIMESTAMPTZ;

COMMENT ON TABLE place_reports IS '맛집 기본 정보 오류·폐업 제보와 다공 관리자 "가게 제보" 처리 결과.';
COMMENT ON COLUMN place_reports.status IS '확인 상태: RECEIVED(접수), APPLIED(반영), REJECTED(반영 안 함).';
COMMENT ON COLUMN place_reports.handled_by IS '처리한 다공 관리자 계정 UUID.';
COMMENT ON COLUMN place_reports.handled_at IS '처리한 시각. 같은 가게 제보를 한 번에 처리하면 같은 값이다.';
COMMENT ON INDEX idx_place_reports_status IS '확인 상태별 제보 목록(관리자 "가게 제보" 접수 목록)용.';

CREATE INDEX idx_place_reports_handled ON place_reports (handled_at DESC) WHERE status <> 'RECEIVED';
COMMENT ON INDEX idx_place_reports_handled IS '관리자 "가게 제보" 반영·반영 안 함 목록(최근 처리 순서)용.';

-- 커뮤니티 DB V1_3과 같은 모양으로, 관리 기록의 대상 ID를 글자로 바꿉니다.
ALTER TABLE admin_action_logs ALTER COLUMN target_id TYPE VARCHAR(40) USING target_id::text;
COMMENT ON COLUMN admin_action_logs.target_id IS '대상 ID(사진 ID, 메뉴 ID, 가게 ID 등).';
COMMENT ON COLUMN admin_action_logs.action_cd IS
    '한 일: PHOTO_BLOCK(사진 가림), PHOTO_UNBLOCK(가림 되돌림), PLACE_REPORTS_APPLY(제보 반영), PLACE_REPORTS_REJECT(반영 안 함), PLACE_CLOSE(폐업 표시), PLACE_REOPEN(폐업 표시 풀기).';
COMMENT ON COLUMN admin_action_logs.target_type IS '대상 종류: RECORD(기록 사진), MENU(메뉴 사진), PLACE(가게).';
