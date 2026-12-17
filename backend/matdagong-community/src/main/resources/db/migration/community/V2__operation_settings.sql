-- 운영자가 바꿔야 하는 값을 코드 대신 DB에 둡니다(2026-12-17 사용자 지시). 다공 관리자 "운영 설정"·"태그 관리"에서 고칩니다.
-- 전에는 같은 숫자·목록이 앱·서버·관리자 화면·약관 문장에 따로 적혀 있어, 하나를 바꾸면 여러 곳을 같이 고치고 배포해야 했습니다.

-- 1) 태그 분류별로 고를 수 있는 수 ---------------------------------------------------------------
CREATE TABLE taste_tag_groups (
    tag_group VARCHAR(20) PRIMARY KEY,
    profile_max SMALLINT NOT NULL,
    record_max SMALLINT NOT NULL,
    updated_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID,
    CONSTRAINT ck_taste_tag_groups_code
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION', 'VISIT')),
    CONSTRAINT ck_taste_tag_groups_profile_max CHECK (profile_max BETWEEN 1 AND 30),
    CONSTRAINT ck_taste_tag_groups_record_max CHECK (record_max BETWEEN 1 AND 30)
);

COMMENT ON TABLE taste_tag_groups IS
    '태그 분류(7개)와 분류마다 고를 수 있는 수. 분류 코드 목록의 기준이라 태그 사전·태그 제안이 이 표를 가리킨다. 다공 관리자 "태그 관리"에서 수를 고친다.';
COMMENT ON COLUMN taste_tag_groups.tag_group IS '분류 코드. 서버 TasteTagGroup·앱 models/tasteTags.ts의 이름과 같다.';
COMMENT ON COLUMN taste_tag_groups.profile_max IS '프로필에서 이 분류로 고를 수 있는 수. 매장 이용(VISIT)은 피하고 싶은 조건의 수.';
COMMENT ON COLUMN taste_tag_groups.record_max IS '기록 한 건에 이 분류로 붙일 수 있는 수. 매장 이용(VISIT)은 기록의 매장 이용 정보 수.';
COMMENT ON COLUMN taste_tag_groups.updated_dt IS '마지막으로 고친 시각.';
COMMENT ON COLUMN taste_tag_groups.updated_by IS '마지막으로 고친 관리자 계정 UUID. 처음 값은 NULL.';

INSERT INTO taste_tag_groups (tag_group, profile_max, record_max) VALUES
    ('CUISINE', 5, 5),
    ('TASTE', 5, 5),
    ('CAFE', 5, 5),
    ('TRAVEL', 10, 10),
    ('MOOD', 10, 10),
    ('OCCASION', 10, 10),
    ('VISIT', 10, 5);

-- 분류 코드 목록을 이 표 한 곳에 둡니다(태그 사전·태그 제안의 CHECK를 외래 키로 바꿈).
ALTER TABLE taste_tags DROP CONSTRAINT ck_taste_tags_group;
ALTER TABLE taste_tags
    ADD CONSTRAINT fk_taste_tags_group FOREIGN KEY (tag_group) REFERENCES taste_tag_groups (tag_group);
ALTER TABLE taste_tag_requests DROP CONSTRAINT ck_taste_tag_requests_group;
ALTER TABLE taste_tag_requests
    ADD CONSTRAINT fk_taste_tag_requests_group FOREIGN KEY (tag_group) REFERENCES taste_tag_groups (tag_group);

-- 2) 운영 기준 숫자와 운영자 정보 -------------------------------------------------------------------
CREATE TABLE operation_settings (
    setting_key VARCHAR(40) PRIMARY KEY,
    setting_value VARCHAR(200) NOT NULL,
    updated_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID
);

COMMENT ON TABLE operation_settings IS
    '운영 기준 숫자(신고·가림·이의 신청·피하고 싶은 조건·알림 보관)와 약관에 들어가는 운영자 정보. 열쇠의 뜻·허용 범위는 서버 OperationSetting이 정한다. 다공 관리자 "운영 설정"에서 고치고, 약관 본문의 {{…}} 자리에 그대로 들어간다.';
COMMENT ON COLUMN operation_settings.setting_key IS '설정 열쇠(서버 OperationSetting 이름).';
COMMENT ON COLUMN operation_settings.setting_value IS '설정 값. 숫자 설정도 글자로 둔다. 운영자 정보는 비어 있을 수 있다(약관에 "준비 중"으로 보임).';
COMMENT ON COLUMN operation_settings.updated_dt IS '마지막으로 고친 시각.';
COMMENT ON COLUMN operation_settings.updated_by IS '마지막으로 고친 관리자 계정 UUID. 처음 값은 NULL.';

INSERT INTO operation_settings (setting_key, setting_value) VALUES
    ('REPORT_REVIEW_REPORTERS', '3'),
    ('REPORT_HIDE_REPORTERS', '5'),
    ('APPEAL_RETRY_DAYS', '15'),
    ('AVOID_MIN_TASTERS', '3'),
    ('AVOID_SHARE_DENOMINATOR', '3'),
    ('AVOID_SHARE_NUMERATOR', '2'),
    ('NOTIFICATION_KEEP_DAYS', '90'),
    ('OPERATOR_NAME', ''),
    ('CONTACT_EMAIL', ''),
    ('PRIVACY_OFFICER', '');

-- 알림 보관 기간은 설정값을 써서 서버가 넣습니다(NotificationService).
ALTER TABLE user_notifications ALTER COLUMN expires_at DROP DEFAULT;
COMMENT ON COLUMN user_notifications.expires_at IS '알림 자동 정리 시각. 만들 때 운영 설정 NOTIFICATION_KEEP_DAYS(처음 90일)만큼 뒤로 정한다.';

-- 3) 구독 상품 -------------------------------------------------------------------------------------
CREATE TABLE subscription_plans (
    term_months SMALLINT PRIMARY KEY,
    price_amt NUMERIC(12, 2) NOT NULL DEFAULT 0,
    on_sale BOOLEAN NOT NULL DEFAULT false,
    updated_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID,
    CONSTRAINT ck_subscription_plans_term CHECK (term_months IN (1, 3, 6, 12)),
    CONSTRAINT ck_subscription_plans_price CHECK (price_amt >= 0)
);

COMMENT ON TABLE subscription_plans IS
    '유료 구독 상품(이용 기간별). 다공 관리자 "운영 설정"에서 판매를 켜고 끄고 가격을 정한다. 앱은 판매 중인 상품만 고르게 한다. 결제는 아직 붙이지 않았다(docs/subscription-payment.md).';
COMMENT ON COLUMN subscription_plans.term_months IS '이용 개월 수(1·3·6·12). 고른 기간마다 자동 연장된다.';
COMMENT ON COLUMN subscription_plans.price_amt IS '한 기간의 가격(원). 구독 회차(user_subscription_history.price_amt)에 이 값을 남긴다.';
COMMENT ON COLUMN subscription_plans.on_sale IS '지금 앱에서 고를 수 있는지. 판매를 꺼도 이미 쓰는 구독은 그대로 연장된다.';
COMMENT ON COLUMN subscription_plans.updated_dt IS '마지막으로 고친 시각.';
COMMENT ON COLUMN subscription_plans.updated_by IS '마지막으로 고친 관리자 계정 UUID. 처음 값은 NULL.';

INSERT INTO subscription_plans (term_months, price_amt, on_sale) VALUES
    (1, 0, true),
    (3, 0, false),
    (6, 0, false),
    (12, 0, false);

ALTER TABLE user_subscription_history DROP CONSTRAINT ck_subscription_history_term;
ALTER TABLE user_subscription_history ADD CONSTRAINT ck_subscription_history_term CHECK (
    (subscription_type = 'FREE' AND term_months IS NULL) OR (subscription_type = 'PAID' AND term_months IS NOT NULL)
);
ALTER TABLE user_subscription_history
    ADD CONSTRAINT fk_subscription_history_plan FOREIGN KEY (term_months) REFERENCES subscription_plans (term_months);
COMMENT ON COLUMN user_subscription_history.term_months IS '유료 회차의 이용 개월 수(구독 상품 subscription_plans). 무료 회차는 NULL.';
COMMENT ON COLUMN user_subscription_history.price_amt IS '해당 구독 회차에 매긴 금액(그때 구독 상품 가격). 결제 연동 전이라 실제로 받지는 않는다.';

-- 4) 이용약관·개인정보 처리방침 ------------------------------------------------------------------------
CREATE TABLE policy_documents (
    doc_type VARCHAR(10) NOT NULL,
    version_no SMALLINT NOT NULL,
    title VARCHAR(40) NOT NULL,
    summary VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    effective_date DATE,
    is_draft BOOLEAN NOT NULL DEFAULT true,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    reg_by UUID,
    PRIMARY KEY (doc_type, version_no),
    CONSTRAINT ck_policy_documents_type CHECK (doc_type IN ('TERMS', 'PRIVACY'))
);

COMMENT ON TABLE policy_documents IS
    '이용약관·개인정보 처리방침의 판. 고칠 때마다 새 판을 더하고, 앱은 가장 높은 판을 보여 준다. 다공 관리자 "운영 설정"에서 고친다.';
COMMENT ON COLUMN policy_documents.doc_type IS '문서 종류: TERMS(이용약관), PRIVACY(개인정보 처리방침).';
COMMENT ON COLUMN policy_documents.version_no IS '판 번호. 1부터 고칠 때마다 1씩 오른다.';
COMMENT ON COLUMN policy_documents.title IS '문서 이름(앱 제목 "맛다공 …").';
COMMENT ON COLUMN policy_documents.summary IS '본문 위 한 줄 안내.';
COMMENT ON COLUMN policy_documents.body IS
    '본문. "## "로 시작하는 줄은 조항 제목, "- "로 시작하는 줄은 목록, 나머지 줄은 문단이다. {{운영자}}처럼 중괄호 두 개로 싼 자리는 운영 설정 값으로 바꿔 보여 준다(서버 PolicyDocuments).';
COMMENT ON COLUMN policy_documents.effective_date IS '시행일. 아직 정하지 않았으면 NULL이고 앱에 "정식 출시일"로 보인다.';
COMMENT ON COLUMN policy_documents.is_draft IS '법률 검토 전 초안인지. 초안이면 앱에 "(초안)"과 안내 문구가 붙는다.';
COMMENT ON COLUMN policy_documents.reg_dt IS '이 판을 만든 시각.';
COMMENT ON COLUMN policy_documents.reg_by IS '이 판을 만든 관리자 계정 UUID. 처음 판은 NULL.';

INSERT INTO policy_documents (doc_type, version_no, title, summary, body) VALUES (
    'TERMS', 1, '이용약관', '맛다공을 쓰는 동안 서로 지킬 약속이에요.', $body$## 제1조 (목적)
이 약관은 {{운영자}}(이하 "운영자")가 제공하는 맛다공 서비스를 이용할 때 운영자와 이용자의 권리, 의무, 책임을 정합니다.
## 제2조 (용어)
- 맛다공: 직접 다녀온 맛집을 기록하고, 입맛이 맞는 맛객의 기록을 구독해 보는 서비스예요.
- 다공 계정: 카카오·네이버 계정으로 만드는 공통 계정이에요. 여다공 등 다른 다공 서비스와 함께 써요.
- 맛객: 맛다공에 가입해 기록을 남기는 이용자예요.
- 기록: 맛객이 남긴 장소, 사진, 추천 메뉴, 태그, 추천 이유 등이에요.
- 구독: 다른 맛객의 새 공개 기록을 피드와 알림으로 받아 보는 기능이에요.
## 제3조 (약관의 게시와 변경)
운영자는 이 약관을 앱의 설정 화면에 게시해요.
약관을 바꿀 때는 시행 7일 전부터 앱에 알려요. 이용자에게 불리하게 바뀌면 30일 전부터 알리고 따로 안내해요.
바뀐 약관에 동의하지 않으면 탈퇴할 수 있어요. 시행일 뒤에도 계속 이용하면 동의한 것으로 봐요.
## 제4조 (가입)
카카오 또는 네이버 계정으로 다공 계정에 로그인한 뒤, 맛객 이름을 정하면 맛다공에 가입돼요.
만 14세 미만은 가입할 수 없어요.
다른 사람의 소셜 계정으로 가입하거나, 다른 사람인 척하는 맛객 이름을 쓰면 안 돼요.
## 제5조 (서비스 내용)
- 맛집 기록: 사진, 추천 메뉴와 가격, 태그, 추천 이유를 남기고 공개 추천과 나만 보기 중에서 고를 수 있어요.
- 발견: 지도와 목록에서 맛객들의 공개 기록을 찾아볼 수 있어요.
- 맛객과 구독: 취향이 비슷한 맛객을 찾고 구독해, 새 기록을 피드와 알림으로 받아요.
- 내 맛집: 하트를 누른 곳과 최근 본 곳을 모아 봐요.
운영자는 더 나은 서비스를 위해 기능을 추가하거나 바꿀 수 있고, 중요한 변경은 미리 알려요.
## 제6조 (기록과 방문 확인)
맛다공은 직접 다녀온 곳의 기록을 모으는 서비스예요. 가 보지 않은 곳을 다녀온 것처럼 기록하면 안 돼요.
기록을 남길 때 기기의 위치로 그 장소에서 {{방문 확인 거리}} 안에 있는지 확인해요. 위치는 이 확인에만 쓰고 저장하지 않아요.
돈, 무료 음식, 할인 등 대가를 받고 남기는 기록(광고·협찬)은 올릴 수 없어요.
## 제7조 (기록의 권리)
기록의 저작권은 기록을 남긴 맛객에게 있어요.
맛객은 운영자가 공개 추천 기록을 맛다공 화면(지도, 피드, 맛객 프로필 등)에 보여 주고, 맛다공을 알리는 데 쓸 수 있도록 허락해요. 이때 화면 크기에 맞게 사진을 줄이거나 자르는 것 외에는 내용을 바꾸지 않아요.
나만 보기 기록은 본인만 볼 수 있고 다른 사람에게 보여 주지 않아요.
기록을 지우거나 탈퇴하면 그 기록은 더 이상 보이지 않아요.
다른 사람이 찍은 사진이나 글을 허락 없이 올리면 안 돼요.
## 제8조 (하면 안 되는 일)
- 가 보지 않은 곳의 기록, 위치를 속여 남기는 기록
- 대가를 받고 남기는 광고·협찬 기록
- 다른 사람의 사진·글을 허락 없이 올리는 일
- 가게나 다른 사람을 근거 없이 헐뜯거나 개인정보를 올리는 일
- 음란하거나 폭력적인 내용, 법에 어긋나는 내용
- 여러 계정으로 같은 곳을 반복 기록하거나 구독자 수를 부풀리는 일
- 서비스에 무리를 주거나, 허락 없이 자동 프로그램으로 정보를 모으는 일
## 제9조 (신고와 조치)
가게 이름·주소·전화번호가 틀렸거나 폐업했으면 맛집 상세의 '잘못된 정보 알려주기'로 알려 주세요.
제8조에 어긋난 기록·사진·닉네임·소개를 보면 맛객 프로필이나 그 기록의 '신고하기'로 알려 주세요. 신고는 그 내용을 올린 맛객에게 쌓이고, 같은 맛객은 확인 전까지 한 번만 신고할 수 있어요.
서로 다른 이용자 {{신고 확인 인원}}명이 신고하면 운영자가 확인해요. 불법·음란한 사진은 신고 1건만으로도 바로 확인해요.
서로 다른 이용자 {{자동 가림 인원}}명이 신고하면 운영자가 확인하기 전이라도 그 맛객의 프로필·기록·사진을 다른 이용자에게 임시로 가리고 새 기록을 막아요. 이때 본인에게 알리고, 확인 결과 문제가 없으면 다시 보이게 해요.
운영자는 확인한 내용에 따라 문제된 기록·사진을 가리거나 지우고, 프로필 가림을 이어 갈 수 있어요. 불법 촬영물·음란물은 필요하면 수사기관에 알려요.
사실이 아닌 줄 알면서 반복해 신고하거나 여러 사람이 짜고 신고하는 것도 제8조 위반으로 보고 같은 기준으로 조치해요.
프로필이 가려진 맛객은 앱에서 이의를 신청할 수 있어요. 받아들여지지 않으면 {{이의 재신청 기간}}일 뒤에 다시 신청할 수 있어요. 그 밖의 조치에 이의가 있으면 {{문의 이메일}}로 알려 주세요. 다시 확인해 결과를 알려 드려요.
## 제10조 (구독과 포인트)
무료 구독은 한 명만 할 수 있고, 여러 맛객을 구독하려면 유료 구독을 써요.
유료 구독은 앱에서 고른 기간마다 자동 연장돼요. 정식 결제를 열기 전까지는 요금을 받지 않아요.
유료 구독의 요금·결제와 포인트(정산·교환 등)는 정식으로 열 때 조건을 미리 안내하고 이 약관을 보완해요.
## 제11조 (서비스 변경과 중단)
점검, 장애, 천재지변 등으로 서비스를 잠시 멈출 수 있어요. 미리 알 수 있으면 먼저 알려요.
서비스를 완전히 끝낼 때는 30일 전부터 알리고, 그동안 내 기록을 확인할 수 있게 해요.
## 제12조 (탈퇴)
설정의 '맛다공 탈퇴'로 언제든 탈퇴할 수 있어요.
탈퇴하면 맛다공에 남긴 기록, 사진, 프로필, 구독, 알림, 포인트 내역이 모두 지워지고 되돌릴 수 없어요.
다공 계정은 다른 다공 서비스에서 함께 쓰므로 맛다공을 탈퇴해도 남아요. 다시 로그인하면 맛다공 가입부터 새로 해요.
## 제13조 (책임의 한계)
맛객의 기록은 그 맛객의 개인적인 경험과 의견이에요. 운영자는 기록의 정확성이나 가게의 맛·서비스를 보증하지 않아요.
가게의 영업시간, 메뉴, 가격은 바뀔 수 있어요. 방문 전에 가게에 직접 확인해 주세요.
운영자의 고의나 중대한 잘못이 아닌 일로 생긴 손해는 책임지지 않아요. 다만 법이 정한 책임은 그대로예요.
## 제14조 (분쟁 해결)
이 약관은 대한민국 법을 따르고, 분쟁은 민사소송법이 정한 법원에서 다뤄요.
궁금한 점이나 불편한 점은 {{문의 이메일}}로 먼저 알려 주세요.
## 부칙
이 약관은 {{시행일}}부터 시행해요.$body$
);

INSERT INTO policy_documents (doc_type, version_no, title, summary, body) VALUES (
    'PRIVACY', 1, '개인정보 처리방침', '맛다공이 어떤 정보를 왜 모으고, 언제 지우는지 알려 드려요.', $body$## 1. 모으는 정보
로그인할 때(다공 계정)
- 카카오·네이버가 알려 주는 회원 고유번호, 프로필 별명
- 선택: 카카오·네이버 프로필 사진(제공에 동의한 경우, 가입할 때 맛객 프로필 사진으로 가져와요)
- 가입·마지막 로그인 시각, 계정 상태
- 선택: 직접 등록한 연락 이메일
맛다공을 이용할 때
- 프로필: 맛객 이름, 소개, 프로필·배경 사진, 활동 지역, 취향 태그
- 기록: 장소, 사진, 추천 메뉴와 가격, 태그, 추천 이유, 공개 범위, 기록 시각
- 활동: 하트, 별로였어요 표시, 최근 본 곳, 기록할 곳(빠른 저장), 구독·구독자, 알림 내역과 알림 설정, 포인트 내역
- 의견: 잘못된 정보 알리기 내용, 태그 제안
- 신고: 내가 낸 맛객 신고(이유, 설명, 신고한 기록의 장소)와 나를 향한 신고의 처리 상태
자동으로 남는 정보
- 접속 기록(IP 주소, 요청 시각, 브라우저 정보), 오류 기록
비밀번호, 실명, 전화번호, 결제 정보는 모으지 않아요.
## 2. 위치 정보
- 기록이나 빠른 기록을 남길 때 기기의 위치를 보내 그 장소 {{방문 확인 거리}} 안에 있는지 확인해요. 확인에만 쓰고 저장하지 않아요.
- 지도의 내 위치와 '내 주변' 보기는 기기 화면 안에서만 쓰고 맛다공 서버에 보내지 않아요.
- 장소를 검색할 때는 가까운 곳부터 찾도록 카카오 장소 검색에 지금 위치를 함께 보낼 수 있어요.
- 기록 사진은 긴 변 960px로 다시 만들어 올리며, 이때 사진 속 촬영 위치 같은 부가 정보는 빠져요.
- 위치 사용은 기기 설정에서 언제든 끌 수 있어요. 끄면 기록 남기기와 내 주변 보기를 쓸 수 없어요.
## 3. 쓰는 목적
- 로그인과 본인 확인, 계정 보호
- 기록 저장과 지도·피드·맛객 프로필에 보여 주기
- 취향이 맞는 맛객 추천, 구독과 알림
- 직접 다녀온 기록인지 확인, 신고 처리와 부정 이용 막기
- 오류 해결과 서비스 개선
## 4. 다른 사람에게 보이는 정보
맛객 이름, 소개, 프로필·배경 사진, 활동 지역, 취향 태그, 구독자 수, 공개 추천 기록은 다른 이용자에게 보여요.
나만 보기 기록, 하트, 최근 본 곳, 알림, 포인트 내역은 본인만 볼 수 있어요.
누가 신고했는지는 신고당한 맛객에게 알리지 않아요.
프로필 비공개로 바꾸면 다른 이용자의 맛객 목록에 나오지 않아요.
## 5. 보관 기간과 지우는 방법
맛다공을 탈퇴하면 맛다공에 저장한 정보(프로필, 기록, 사진, 하트, 구독, 알림, 포인트 내역, 신고 내역)를 바로 지워요.
다만 탈퇴 전에 내 구독자에게 이미 보낸 새 기록 알림(닉네임, 가게 이름)은 받은 사람의 알림함에 남았다가 알림 보관 기간({{알림 보관 일수}}일)이 지나면 지워져요.
다공 계정(회원 고유번호, 별명)은 다른 다공 서비스에서 함께 쓰므로 맛다공 탈퇴 뒤에도 남아요. 다공 계정까지 지우려면 문의처로 알려 주세요.
접속 기록은 통신비밀보호법에 따라 3개월 동안 보관한 뒤 지워요.
지울 때는 다시 살릴 수 없는 방법으로 지워요.
## 6. 다른 곳에 주는 정보
이용자의 정보를 다른 회사에 팔거나 넘기지 않아요. 법에 따라 수사기관 등이 정식으로 요청할 때만 예외예요.
## 7. 맡기는 일과 해외 보관
서비스 운영을 위해 아래 업체에 일부 일을 맡겨요.
- Neon, Inc.: 데이터베이스 보관. 서버는 싱가포르(AWS 아시아태평양 리전)에 있어 위 1번 정보가 싱가포르로 옮겨져 보관돼요. 탈퇴하거나 맡긴 일이 끝날 때까지 보관해요.
- 카카오: 카카오 로그인, 지도와 장소 검색
- 네이버: 네이버 로그인
- [서버 운영 업체]: 서비스 서버 운영(출시 때 정해요)
해외 보관을 원하지 않으면 탈퇴할 수 있어요. 다만 그 경우 서비스를 이용할 수 없어요.
## 8. 이용자의 권리
- 프로필 편집에서 내 정보를 보고 고칠 수 있어요.
- 기록 지우기와 맛다공 탈퇴로 언제든 정보를 지울 수 있어요.
- 알림 설정에서 받을 알림을 고를 수 있어요.
- 그 밖에 열람, 정정, 삭제, 처리 정지를 원하면 {{문의 이메일}}로 알려 주세요. 10일 안에 처리해요.
만 14세 미만은 가입할 수 없어 아동의 개인정보는 모으지 않아요.
## 9. 안전하게 지키는 방법
- 모든 통신은 암호화(HTTPS)해요.
- 로그인은 카카오·네이버로만 하므로 비밀번호를 보관하지 않아요.
- 로그인 토큰은 짧은 시간(30분)만 쓸 수 있고, 탈퇴하면 맛다공 로그인 기록을 지워요.
- 정보에 접근할 수 있는 사람과 서버를 최소한으로 제한해요.
## 10. 쿠키와 브라우저 저장소
로그인 상태를 이어 가려고 다공 로그인 화면에서 쿠키를 써요. 맛다공 앱은 로그인 토큰과 보던 화면 상태를 브라우저 저장소에 잠시 보관해요.
광고나 다른 사이트 추적에는 쓰지 않아요. 브라우저 설정에서 지울 수 있지만, 지우면 다시 로그인해야 해요.
## 11. 개인정보 보호책임자
- 책임자: {{개인정보 보호책임자}}
- 연락처: {{문의 이메일}}
## 12. 도움을 받을 수 있는 곳
- 개인정보분쟁조정위원회: 1833-6972 (kopico.go.kr)
- 개인정보침해신고센터: 118 (privacy.kisa.or.kr)
- 대검찰청: 1301 (spo.go.kr)
- 경찰청: 182 (ecrm.police.go.kr)
## 13. 처리방침의 변경
이 처리방침을 바꿀 때는 시행 7일 전부터 앱에 알려요. 모으는 정보나 목적이 늘어나면 30일 전부터 알려요.
이 처리방침은 {{시행일}}부터 시행해요.$body$
);

-- 운영 설정·구독 상품·약관·분류 한도를 바꾼 일도 관리 기록에 남깁니다(대상 ID는 설정 열쇠·기간·문서 종류·분류 코드).
COMMENT ON COLUMN admin_action_logs.target_type IS
    '대상 종류: AVATAR(프로필 사진), COVER(배경 사진), MENU·RECORD(장소 DB 사진을 본 표시), TASTER, APPEAL, TAG_REQUEST, TAG, SETTING(운영 설정), PLAN(구독 상품), POLICY(약관), TAG_GROUP(분류 한도) 등.';
COMMENT ON COLUMN admin_action_logs.target_id IS
    '대상 ID(사진·신고·요청은 UUID, 태그는 tag_id 번호, 운영 설정은 setting_key, 구독 상품은 개월 수, 약관은 doc_type, 분류는 tag_group을 글자로).';
