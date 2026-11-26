-- 2026-11-26 취향 태그 합치기(V50) 뒤 정리: 지금 동작과 어긋난 표·칼럼 설명만 고칩니다(스키마는 그대로).

COMMENT ON TABLE taste_tags IS
    '취향 태그(맛객 프로필에 공개 · 맛객 취향 % 계산)·피하고 싶은 조건이 함께 쓰는 태그 사전(7개 분류 tag_group). '
    '장소 서비스의 기록 태그·매장 이용 조건은 이 이름(tag_name)과 같게 저장한다. 내용은 마이그레이션으로만 바꾼다.';

COMMENT ON TABLE user_notification_settings IS
    '계정별 알림 수신 설정. 행이 없으면 컬럼 기본값으로 본다. 본인 맛집 등록 완료 알림과 신고 누적으로 가려졌다는 안내(SYSTEM_NOTICE)는 '
    '설정과 관계없이 보낸다.';

COMMENT ON COLUMN taste_tag_requests.request_rsn IS '제안 이유(선택). 관리자 검토에 쓰고, 내 제안 자세히 보기에도 보여 준다.';
COMMENT ON COLUMN taste_tag_requests.reviewer_id IS
    '검토한 관리자 계정 UUID. 다공 공통 관리자(dagong-admin)로 검토할 때 채운다(지금은 비어 있음).';
