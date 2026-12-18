-- 커뮤니티 DB 정리(2026-12-18 점검): 쓰지 않는 값·색인을 빼고, 지금 코드와 어긋난 설명을 고칩니다.

-- 1) 구독 회차 상태의 PENDING(결제 대기)·FAILED(결제 실패)는 쓰는 코드가 없고, 결제 기준 문서(docs/subscription-payment.md)에도
--    이 값을 쓴다는 정함이 없어 뺍니다. 결제를 붙일 때 그 흐름에 맞춰 상태를 다시 정합니다. 회차는 늘 상태를 정해 넣으므로
--    (SubscriptionService.openPeriod) 기본값도 뺍니다.
DROP INDEX uk_subscription_history_pending;
ALTER TABLE user_subscription_history ALTER COLUMN period_st DROP DEFAULT;
ALTER TABLE user_subscription_history DROP CONSTRAINT ck_subscription_history_status;
ALTER TABLE user_subscription_history
    ADD CONSTRAINT ck_subscription_history_status CHECK (period_st IN ('ACTIVE', 'EXPIRED', 'CANCELED'));
COMMENT ON COLUMN user_subscription_history.period_st IS
    '회차 상태: ACTIVE(이용 중), EXPIRED(기간 만료), CANCELED(해지·무료 구독 교체·유료로 바꾸며 끝냄). '
    '결제 대기·실패 상태는 정식 결제를 붙일 때 정한다.';
COMMENT ON COLUMN user_subscription_history.reg_dt IS '구독 회차 생성 시각(기록용, 화면·처리에서 읽지 않음).';

COMMENT ON COLUMN user_subscriptions.auto_renew IS
    '유료 구독 자동 연장: TRUE면 종료일에 같은 개월 수로 다음 회차를 이어 열고, FALSE면 해지 예약(종료일까지 이용 후 끝남). 무료 구독은 늘 TRUE. '
    '결제 연동 전이라 이어 여는 회차에는 그때 구독 상품 가격만 남기고 실제로 결제하지 않는다(SubscriptionService.renew).';

-- 2) 관리자 "사용자 관리" 목록은 가입 순서(reg_dt DESC, account_id DESC)로 나눠 읽습니다(UserAdministration.users).
CREATE INDEX idx_user_profiles_reg ON user_profiles (reg_dt DESC, account_id DESC);
COMMENT ON INDEX idx_user_profiles_reg IS '관리자 사용자 관리 목록(최근 가입 순서로 이어 읽기)용.';

-- 3) 확인 전 신고만 보던 색인은 남은 신고 색인(idx_taster_reports_target_valid, 확인 전 + 신고 맞음)과 겹쳐 지웁니다.
--    맛객별 확인 전 신고 처리(TasterReportModeration.decide)도 그 색인으로 찾습니다.
DROP INDEX idx_taster_reports_target_pending;

-- 4) 관리자 사진 목록은 (올린·가린 시각, 종류, 사진 ID) 순서로 이어 읽고, 프로필 사진의 ID는 사진 번호(profile_img_id)입니다
--    (ProfilePhotoModeration). 색인 둘째 칸을 계정 ID에서 사진 번호로 바꿉니다.
DROP INDEX idx_user_profiles_img_reg;
CREATE INDEX idx_user_profiles_img_reg
    ON user_profiles (profile_img_reg_dt, profile_img_id) WHERE profile_img_id IS NOT NULL;
COMMENT ON INDEX idx_user_profiles_img_reg IS '관리자 새 사진 목록(프로필 사진, 올린 시각 · 사진 번호 순서)용.';
DROP INDEX idx_user_profiles_img_blocked;
CREATE INDEX idx_user_profiles_img_blocked
    ON user_profiles (profile_img_blocked_at DESC, profile_img_id DESC) WHERE profile_img_blocked_at IS NOT NULL;
COMMENT ON INDEX idx_user_profiles_img_blocked IS '관리자 가린 사진 목록(프로필 사진, 가린 시각 최신순)용.';

-- 5) 설명 고치기: 숫자로 적은 기준은 지금 관리자 "운영 설정"(operation_settings) 값입니다.
COMMENT ON INDEX idx_user_profile_tags_tag IS
    '태그별로 고른 프로필 찾기: 관리자 "태그 관리"의 태그별 프로필 수 세기와 지우기 전 확인(TasteTagDictionary).';
COMMENT ON INDEX idx_user_excluded_tags_tag IS
    '태그별로 고른 프로필 찾기: 관리자 "태그 관리"의 태그별 프로필 수 세기와 지우기 전 확인(TasteTagDictionary).';
COMMENT ON TABLE user_excluded_tags IS
    '나만 보는 피하고 싶은 조건(VISIT 태그 중 visit_role이 AVOID·BOTH인 것). 공개 기록을 남긴 맛객이 운영 설정의 기준 인원'
    '(AVOID_MIN_TASTERS) 이상이고 그중 기준 비율(AVOID_SHARE_NUMERATOR/AVOID_SHARE_DENOMINATOR) 이상이 같은 조건을 고른 맛집은 '
    '발견·피드·스토리·맛객 프로필에서 뺀다(place 모듈 AvoidedPlaces, 조건은 TasterDirectory로 읽음). '
    '내가 기록·하트·다녀온 곳은 빼지 않는다. 다른 사용자에게 보이지 않는다.';
COMMENT ON TABLE user_notifications IS
    '사용자별 알림함. 제목과 내용은 발생 시점에 저장해 장소·기록이 지워져도 남고, 운영 설정 NOTIFICATION_KEEP_DAYS 동안 보관한다. '
    '사용자가 지우면 지우고, 받는 사람이 탈퇴하면 받은 알림을, 구독한 사람이 탈퇴하면 그 사람을 가리키는 새 구독자 알림을 지운다.';
COMMENT ON COLUMN user_notifications.notification_type IS
    '알림 종류: PLACE_RECORD_CREATED(내 맛집 등록 완료), TASTER_NEW_PLACE(구독 맛객의 새 공개 기록), NEW_SUBSCRIBER(새 구독자), '
    'SYSTEM_NOTICE(운영 안내: 신고 누적 가림·풀림, 이의 신청 답변, 태그 제안 결과, 가게 제보 처리 결과, 메뉴·가격 제보, '
    '기록한 가게의 폐업·이전).';
COMMENT ON COLUMN user_notifications.event_key IS
    '같은 이벤트 재전송으로 알림이 중복 생성되지 않게 하는 식별자(예: 새 기록 알림은 기록 ID). 받는 사람마다 고유하다. '
    '보관 기간이 지난 알림과 키가 겹치면 그 행을 새 알림으로 바꿔 쓴다(NotificationService ON_EVENT_CONFLICT).';
COMMENT ON TABLE user_notification_settings IS
    '계정별 알림 수신 설정. 행이 없으면 컬럼 기본값으로 본다. 본인 맛집 등록 완료 알림과 운영 안내(SYSTEM_NOTICE)는 설정과 관계없이 보낸다.';
COMMENT ON COLUMN taster_moderations.review_requested_at IS
    '관리자 확인 목록에 오른 시각. 확인 전 신고가 있고 남은 신고(확인 전 + 신고 맞음)를 낸 사람이 운영 설정 REPORT_REVIEW_REPORTERS '
    '이상이거나 확인 전 불법·음란 사진 신고가 있으면 채우고, 확인 전 신고를 모두 처리하면 비운다(ReportThresholds).';
COMMENT ON COLUMN taster_moderations.hidden_at IS
    '자동으로 가린 시각. 남은 신고(확인 전 + 신고 맞음)를 낸 사람이 운영 설정 REPORT_HIDE_REPORTERS 이상이면 채우고, 그 아래가 되면 '
    '비운다(ReportThresholds). 가려진 동안 다른 맛객에게 프로필·기록·사진을 보이지 않으며 새 기록을 막는다.';
COMMENT ON TABLE taster_appeals IS
    '신고로 가려진 맛객의 이의 신청. 가려진 동안 한 번에 하나만 받고, 처리한 뒤 운영 설정 APPEAL_RETRY_DAYS가 지나야 다시 받는다'
    '(TasterAppealService).';
