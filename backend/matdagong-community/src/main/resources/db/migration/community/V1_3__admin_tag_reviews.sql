-- 다공 관리자 "태그 요청"·"태그 관리"(dagong-admin)를 위한 변경입니다.

-- 태그 사전은 이제 관리자 화면에서 더하고 고칩니다. 이미 쓴 태그는 지우지 않고 숨깁니다.
ALTER TABLE taste_tags ADD COLUMN hidden_at TIMESTAMPTZ;

COMMENT ON TABLE taste_tags IS
    '취향 태그(맛객 프로필에 공개 · 맛객 취향 % 계산)·피하고 싶은 조건이 함께 쓰는 태그 사전(7개 분류 tag_group). '
    '장소 서비스의 기록 태그·매장 이용 조건은 이 이름(tag_name)과 같게 저장한다. 다공 관리자 "태그 관리"·"태그 요청"으로 더하고 고치되, '
    '매장 이용(VISIT) 분류는 앱 기록 화면에 묶음째 고정돼 있어 마이그레이션(과 앱 업데이트)으로만 바꾼다.';
COMMENT ON COLUMN taste_tags.sort_order IS
    '화면 표시 순서. 분류 시작값(CUISINE 100 … VISIT 800) + 분류 안 순번(1~99). 관리자가 순서를 바꾸면 그 분류를 다시 매긴다.';
COMMENT ON COLUMN taste_tags.hidden_at IS
    '관리자가 숨긴 시각(NULL이면 보임). 숨긴 태그는 새로 고를 수 없고, 이미 고른 프로필·기록에는 그대로 남는다.';

-- 태그 요청 검토 결과(관리자 화면이 채움)
COMMENT ON COLUMN taste_tag_requests.reviewer_id IS '검토한 다공 관리자 계정 UUID.';
COMMENT ON COLUMN taste_tag_requests.review_note IS '거절 사유 등 관리자가 남긴 안내(선택). 알림과 내 제안 자세히 보기에 보여 준다.';
COMMENT ON COLUMN taste_tag_requests.review_dt IS '관리자가 검토한 시각.';
COMMENT ON COLUMN taste_tag_requests.tag_group IS
    '태그가 속할 분류(taste_tags.tag_group과 같은 값). 처음엔 사용자가 고른 분류이고, 관리자가 바꿔 승인하면 바꾼 분류로 고친다.';

-- 처리 끝 목록(최근 검토 순서)
CREATE INDEX idx_taste_tag_requests_reviewed ON taste_tag_requests (review_dt DESC) WHERE request_st <> 'PENDING';
COMMENT ON INDEX idx_taste_tag_requests_reviewed IS '관리자 "태그 요청" 처리 끝 목록(최근 검토 순서)용.';

-- 태그는 SMALLINT 번호라 관리 기록의 대상 ID를 글자로 바꿉니다(장소 DB V1_2와 같은 모양).
ALTER TABLE admin_action_logs ALTER COLUMN target_id TYPE VARCHAR(40) USING target_id::text;
COMMENT ON COLUMN admin_action_logs.target_id IS
    '대상 ID(사진·신고·요청은 UUID, 태그는 tag_id 번호를 글자로).';
COMMENT ON COLUMN admin_action_logs.target_type IS
    '대상 종류: AVATAR(프로필 사진), COVER(배경 사진), MENU·RECORD(장소 DB 사진을 본 표시), TASTER, APPEAL, TAG_REQUEST, TAG 등.';
