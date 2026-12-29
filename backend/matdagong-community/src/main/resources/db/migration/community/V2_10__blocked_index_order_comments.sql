-- 출시 전 정리(2026-12-29 점검): 최신순 목록 색인의 둘째 칸 방향을 조회 순서와 맞추고, 지금 동작과 어긋난 설명을 고칩니다.

-- 1) 관리자 "가린 사진" 목록(ProfilePhotoModeration.blockedPhotos, 공통 PhotoModeration.BLOCKED_BEFORE)과 이의 신청 "처리 끝" 목록
--    (TasterAppealModeration.handledAppeals)은 (시각, ID)를 모두 최신순(DESC)으로 이어 읽습니다. 색인 둘째 칸도 같은 방향으로 다시
--    만듭니다(프로필 사진 색인 idx_user_profiles_img_blocked는 이미 같은 방향).
DROP INDEX idx_user_profile_cover_photos_blocked;
CREATE INDEX idx_user_profile_cover_photos_blocked
    ON user_profile_cover_photos (blocked_at DESC, photo_id DESC) WHERE blocked_at IS NOT NULL;
COMMENT ON INDEX idx_user_profile_cover_photos_blocked IS '관리자 가린 사진 목록(배경 사진, 가린 시각 최신순)용.';
DROP INDEX idx_taster_appeals_handled;
CREATE INDEX idx_taster_appeals_handled
    ON taster_appeals (handled_at DESC, appeal_id DESC) WHERE handled_at IS NOT NULL;
COMMENT ON INDEX idx_taster_appeals_handled IS '관리자 이의 신청 처리 끝 목록(처리한 시각 최신순)용.';

-- 2) 설명 고치기: 맛객 처리 상태에는 신고 누적(확인 목록·자동 가림)뿐 아니라 관리자가 계정을 막은 시각도 있습니다.
COMMENT ON TABLE taster_moderations IS
    '맛객 처리 상태. 신고 누적에 따른 관리자 확인 목록(review_requested_at)·자동 가림(hidden_at)과 관리자가 사용자 관리에서 계정을 막은 '
    '시각(blocked_at)을 함께 둔다. 가려졌거나 막힌 맛객은 다른 사람에게 프로필·기록이 보이지 않는다.';

-- 3) 설명 고치기: 관리 기록은 처음의 사진 가리기 말고도 신고·이의 신청·태그·계정 막기·설정 바꾸기를 모두 남깁니다.
COMMENT ON COLUMN admin_action_logs.action_cd IS
    '한 일: PHOTO_BLOCK·PHOTO_UNBLOCK(사진 가림·되돌림), PHOTOS_SEEN(새 사진을 여기까지 다 봄), TASTER_REPORTS_KEEP·TASTER_REPORTS_CLEAR'
    '(맛객 신고 맞음·문제 없음), APPEAL_ACCEPT·APPEAL_REJECT(이의 신청 받아들임·받아들이지 않음), TAG_REQUEST_APPROVE·TAG_REQUEST_REJECT'
    '(태그 요청 승인·거절), TAG_ADD·TAG_RENAME·TAG_MOVE·TAG_REORDER·TAG_HIDE·TAG_SHOW·TAG_ROLE·TAG_PICK_ONE·TAG_DELETE(태그 사전), '
    'TAG_GROUP_LIMIT(분류별 고를 수), USER_BLOCK·USER_UNBLOCK(계정 막기·풀기), SETTING_CHANGE(운영 설정), PLAN_CHANGE(구독 상품), '
    'POLICY_SAVE(약관 새 판).';
COMMENT ON COLUMN admin_action_logs.target_id IS
    '대상 ID(사진·맛객·이의 신청·태그 요청 묶음은 UUID, 태그는 tag_id 번호, 운영 설정은 setting_key, 구독 상품은 개월 수, 약관은 doc_type, '
    '분류 한도와 태그 순서 바꾸기 TAG_REORDER는 tag_group을 글자로).';
COMMENT ON COLUMN admin_action_logs.reason IS
    '처리 이유나 고른 값의 코드. 사진 가림은 block_reason과 같은 값, 태그 더하기·옮기기·지우기·순서 바꾸기와 태그 요청 승인은 분류 코드'
    '(tag_group), TAG_ROLE은 매장 이용 태그의 쓰는 곳(visit_role), TAG_PICK_ONE은 하나만 고르기 묶음 열쇠, USER_BLOCK은 막은 범위. '
    '그 밖에는 비어 있다(관리자가 적은 이유·바뀐 값은 memo).';
