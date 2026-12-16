-- 2026-12-16 운영 전 버전 초기화: 그동안의 V1~V59를 합친 최초 구조. 이후 작은 변경은 V1_1, V1_2…, 큰 변경은 V2로 올립니다.
-- 공통 계정 UUID(account_id 등)는 dagong-auth가 소유하므로 인증 DB 계정에는 외래 키를 두지 않고,
-- 이 DB 안에서는 맛객 프로필(user_profiles)에만 연결합니다.

-- 맛객 프로필: 표시 이름·소개·프로필 사진·활동 범위와 지역
CREATE TABLE user_profiles (
    account_id UUID PRIMARY KEY,
    nickname VARCHAR(30) NOT NULL,
    intro VARCHAR(300),
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    avatar_variant SMALLINT NOT NULL DEFAULT 1,
    profile_img_data BYTEA,
    profile_img_mime_type VARCHAR(32),
    activity_scope VARCHAR(16) NOT NULL DEFAULT 'LOCAL',
    activity_regions VARCHAR(50)[] NOT NULL DEFAULT '{}',
    profile_img_id UUID,
    CONSTRAINT uk_user_profiles_nickname UNIQUE (nickname),
    CONSTRAINT ck_user_profiles_avatar_variant CHECK (avatar_variant BETWEEN 1 AND 10),
    CONSTRAINT ck_user_profiles_img_mime CHECK (profile_img_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT ck_user_profiles_img_pair CHECK ((profile_img_data IS NULL) = (profile_img_mime_type IS NULL)),
    CONSTRAINT ck_user_profiles_img_id CHECK ((profile_img_data IS NULL) = (profile_img_id IS NULL)),
    CONSTRAINT ck_user_profiles_activity_scope CHECK (activity_scope IN ('LOCAL', 'TRAVEL', 'BOTH')),
    -- 활동 지역은 3곳까지, 여행·드라이브(TRAVEL)만 하는 맛객은 지역을 비웁니다.
    CONSTRAINT ck_user_profiles_activity_regions
        CHECK (cardinality(activity_regions) <= 3 AND (activity_scope <> 'TRAVEL' OR cardinality(activity_regions) = 0))
);

COMMENT ON TABLE user_profiles IS '맛다공 사용자 프로필과 취향 설정.';
COMMENT ON COLUMN user_profiles.account_id IS '공통 계정 UUID.';
COMMENT ON COLUMN user_profiles.nickname IS '맛다공 표시 이름.';
COMMENT ON COLUMN user_profiles.intro IS '공개 프로필 소개(300자까지). 쓰지 않으면 NULL이고, 화면이 기본 문구를 대신 보여 준다.';
COMMENT ON COLUMN user_profiles.reg_dt IS '프로필 생성 시각.';
COMMENT ON COLUMN user_profiles.upd_dt IS '프로필 수정 시각.';
COMMENT ON COLUMN user_profiles.avatar_variant IS '프로필 사진이 없을 때 보여 줄 기본 캐릭터 번호(1~10). 처음 만들 때 무작위로 정한다.';
COMMENT ON COLUMN user_profiles.profile_img_data IS '프로필 사진 파일(5MB 이하). 없으면 기본 캐릭터(avatar_variant)를 보여 준다.';
COMMENT ON COLUMN user_profiles.profile_img_mime_type IS
    '프로필 사진 형식: image/jpeg, image/png, image/webp. 사진이 없으면 NULL.';
COMMENT ON COLUMN user_profiles.activity_scope IS '맛객의 활동 범위: LOCAL(지역 중심), TRAVEL(여행·드라이브), BOTH(둘 다).';
COMMENT ON COLUMN user_profiles.activity_regions IS
    '맛객의 활동 지역(최대 3곳, 고른 순서). 예: {서울특별시 마포구 연남동, 서울특별시}. 활동 범위가 TRAVEL이면 비운다.';
COMMENT ON COLUMN user_profiles.profile_img_id IS
    '프로필 사진 번호. 사진을 바꿀 때마다 새로 정하고 사진 주소(/media/profiles/<계정>/avatar/<번호>)에 쓴다. 사진이 없으면 NULL.';

-- 맛객 프로필 배경 사진 갤러리(0번이 대표 배경)
CREATE TABLE user_profile_cover_photos (
    photo_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    photo_data BYTEA NOT NULL,
    mime_type VARCHAR(32) NOT NULL,
    sort_no SMALLINT NOT NULL,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_user_profile_cover_photos_order UNIQUE (account_id, sort_no),
    CONSTRAINT ck_user_profile_cover_photos_mime CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp'))
);

COMMENT ON TABLE user_profile_cover_photos IS '맛객 프로필 상단 배경에 표시할 사진과 순서.';
COMMENT ON COLUMN user_profile_cover_photos.photo_id IS
    '배경 사진 UUID. 사진 주소(/media/profiles/{계정}/covers/{사진})에 쓴다.';
COMMENT ON COLUMN user_profile_cover_photos.account_id IS '배경 사진 주인 맛객의 공통 계정 UUID. 프로필을 지우면 함께 지운다.';
COMMENT ON COLUMN user_profile_cover_photos.photo_data IS '배경 사진 파일(한 장 5MB 이하).';
COMMENT ON COLUMN user_profile_cover_photos.mime_type IS '배경 사진 형식: image/jpeg, image/png, image/webp.';
COMMENT ON COLUMN user_profile_cover_photos.sort_no IS '갤러리 표시 순서. 0부터 빈틈없이 매기고, 0번이 대표 배경이다.';
COMMENT ON COLUMN user_profile_cover_photos.reg_dt IS '배경 사진 등록 시각.';

-- 취향 태그 사전: 맛객 취향 태그·기록 태그·매장 이용 조건·피하고 싶은 조건이 함께 쓰는 이름 목록
CREATE TABLE taste_tags (
    tag_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tag_name VARCHAR(30) NOT NULL UNIQUE,
    sort_order SMALLINT NOT NULL,
    tag_group VARCHAR(20) NOT NULL,
    visit_role VARCHAR(8),
    CONSTRAINT ck_taste_tags_group
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION', 'VISIT')),
    -- 매장 이용(VISIT) 태그만 역할을 갖습니다.
    CONSTRAINT ck_taste_tags_visit_role
        CHECK ((tag_group = 'VISIT') = (visit_role IS NOT NULL) AND (visit_role IS NULL OR visit_role IN ('SEEK', 'AVOID', 'BOTH')))
);

COMMENT ON TABLE taste_tags IS
    '취향 태그(맛객 프로필에 공개 · 맛객 취향 % 계산)·피하고 싶은 조건이 함께 쓰는 태그 사전(7개 분류 tag_group). '
    '장소 서비스의 기록 태그·매장 이용 조건은 이 이름(tag_name)과 같게 저장한다. 내용은 마이그레이션으로만 바꾼다.';
COMMENT ON COLUMN taste_tags.tag_id IS '태그 번호.';
COMMENT ON COLUMN taste_tags.tag_name IS '화면에 표시할 태그명.';
COMMENT ON COLUMN taste_tags.sort_order IS '화면 표시 순서. 분류 시작값(CUISINE 100 … VISIT 800) + 분류 안 순번.';
COMMENT ON COLUMN taste_tags.tag_group IS
    '태그 분류: CUISINE(음식 종류), TASTE(맛·특징), CAFE(카페·디저트), TRAVEL(여행·나들이), MOOD(뷰·분위기), OCCASION(누구와·언제), VISIT(매장 이용 — 기록의 매장 이용 조건과 피하고 싶은 조건).';
COMMENT ON COLUMN taste_tags.visit_role IS
    '매장 이용(VISIT) 태그의 역할: SEEK(찾아가는 이유, 발견 필터), AVOID(피하는 이유, 피하고 싶은 조건), BOTH(사람마다 다름, 두 곳 모두). '
    '다른 분류는 NULL. 기록하기의 매장 이용은 역할과 관계없이 모두 고른다.';

-- 기본 태그 목록. 저장된 선택과 맞도록 그동안 쓰던 태그 번호를 그대로 둡니다.
INSERT INTO taste_tags (tag_id, tag_group, tag_name, sort_order, visit_role) OVERRIDING SYSTEM VALUE VALUES
    (1, 'CUISINE', '한식', 101, NULL),
    (3, 'CUISINE', '고기·구이', 102, NULL),
    (108, 'CUISINE', '국밥·찌개', 103, NULL),
    (5, 'CUISINE', '면·국수', 104, NULL),
    (6, 'CUISINE', '해산물·회', 105, NULL),
    (7, 'CUISINE', '일식', 106, NULL),
    (9, 'CUISINE', '중식', 107, NULL),
    (10, 'CUISINE', '양식', 108, NULL),
    (13, 'CUISINE', '분식', 109, NULL),
    (109, 'CUISINE', '치킨·피자·버거', 110, NULL),
    (12, 'CUISINE', '아시안', 111, NULL),
    (110, 'CUISINE', '술집', 112, NULL),
    (16, 'CUISINE', '비건·채식', 113, NULL),

    (17, 'TASTE', '매콤·얼큰', 201, NULL),
    (18, 'TASTE', '순한 맛', 202, NULL),
    (20, 'TASTE', '담백한', 203, NULL),
    (19, 'TASTE', '국물이 진한', 204, NULL),
    (22, 'TASTE', '달콤한', 205, NULL),
    (25, 'TASTE', '불향', 206, NULL),
    (26, 'TASTE', '양이 넉넉한', 207, NULL),
    (28, 'TASTE', '가성비 좋은', 208, NULL),

    (29, 'CAFE', '커피 맛집', 301, NULL),
    (111, 'CAFE', '빵 맛집', 302, NULL),
    (112, 'CAFE', '디저트·케이크', 303, NULL),
    (113, 'CAFE', '브런치', 304, NULL),
    (34, 'CAFE', '대형 카페', 305, NULL),
    (114, 'CAFE', '한옥·전통찻집', 306, NULL),
    (115, 'CAFE', '작업하기 좋은', 307, NULL),
    (116, 'CAFE', '빙수·아이스크림', 308, NULL),
    (52, 'CAFE', '떡·전통 디저트', 309, NULL),
    (53, 'CAFE', '시그니처 음료', 310, NULL),

    (54, 'TRAVEL', '드라이브 코스', 501, NULL),
    (55, 'TRAVEL', '가는 길에 들르기 좋은', 502, NULL),
    (56, 'TRAVEL', '여행지 대표 맛집', 503, NULL),
    (57, 'TRAVEL', '현지인 단골집', 504, NULL),
    (59, 'TRAVEL', '시장 맛집', 505, NULL),
    (62, 'TRAVEL', '휴게소·국도변', 506, NULL),
    (64, 'TRAVEL', '산책·나들이 코스', 507, NULL),

    (66, 'MOOD', '오션뷰', 601, NULL),
    (117, 'MOOD', '자연 뷰', 602, NULL),
    (118, 'MOOD', '야경·노을', 603, NULL),
    (119, 'MOOD', '루프탑·테라스', 604, NULL),
    (73, 'MOOD', '통창·탁 트인', 605, NULL),
    (75, 'MOOD', '감성 인테리어', 606, NULL),
    (77, 'MOOD', '노포', 607, NULL),
    (78, 'MOOD', '조용한', 608, NULL),
    (79, 'MOOD', '고급스러운', 609, NULL),

    (120, 'OCCASION', '혼자 가기 좋은', 701, NULL),
    (121, 'OCCASION', '데이트·기념일', 702, NULL),
    (84, 'OCCASION', '가족 외식', 703, NULL),
    (85, 'OCCASION', '아이와 함께', 704, NULL),
    (87, 'OCCASION', '친구 모임', 705, NULL),
    (88, 'OCCASION', '단체·회식', 706, NULL),
    (90, 'OCCASION', '술 한잔', 707, NULL),
    (89, 'OCCASION', '해장', 708, NULL),

    (92, 'VISIT', '주차 편리', 801, 'SEEK'),
    (122, 'VISIT', '주차 어려움', 802, 'AVOID'),
    (95, 'VISIT', '예약 권장', 803, 'BOTH'),
    (96, 'VISIT', '웨이팅 있는 곳', 804, 'AVOID'),
    (97, 'VISIT', '브레이크타임 있음', 805, 'AVOID'),
    (98, 'VISIT', '늦게까지 영업', 806, 'SEEK'),
    (100, 'VISIT', '반려동물 동반', 807, 'BOTH'),
    (101, 'VISIT', '노키즈존', 808, 'AVOID'),
    (102, 'VISIT', '아이 의자 있음', 809, 'SEEK'),
    (103, 'VISIT', '단체석·룸', 810, 'SEEK'),
    (104, 'VISIT', '테라스·야외석', 811, 'SEEK'),
    (105, 'VISIT', '포장 가능', 812, 'SEEK'),
    (106, 'VISIT', '친절 경험', 813, 'SEEK'),
    (107, 'VISIT', '불친절 경험', 814, 'AVOID');
-- 다음에 추가하는 태그가 기존 번호 뒤(123번부터)를 받도록 맞춥니다.
SELECT setval(pg_get_serial_sequence('taste_tags', 'tag_id'), 122);

-- 맛객 프로필에 공개하는 취향 태그(매장 이용 VISIT 제외)
CREATE TABLE user_profile_tags (
    account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    tag_id SMALLINT NOT NULL REFERENCES taste_tags (tag_id),
    PRIMARY KEY (account_id, tag_id)
);

-- 같은 태그를 고른 맛객 찾기(취향 % 계산)
CREATE INDEX idx_user_profile_tags_tag ON user_profile_tags (tag_id, account_id);

COMMENT ON TABLE user_profile_tags IS
    '맛객의 취향 태그(매장 이용 VISIT을 뺀 분류, 분류별 한도 안). 맛객 프로필에 공개되고 내 맛객 취향 %(TasteMatch) 계산에도 쓴다.';
COMMENT ON COLUMN user_profile_tags.account_id IS '맛객 계정 UUID.';
COMMENT ON COLUMN user_profile_tags.tag_id IS '공개 프로필에 연결한 SMALLINT 태그 번호.';

-- 나만 보는 피하고 싶은 조건(VISIT 태그 중 AVOID·BOTH)
CREATE TABLE user_excluded_tags (
    account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    tag_id SMALLINT NOT NULL REFERENCES taste_tags (tag_id),
    PRIMARY KEY (account_id, tag_id)
);

-- 같은 조건을 고른 맛객 모으기(place 모듈 AvoidedPlaces)
CREATE INDEX idx_user_excluded_tags_tag ON user_excluded_tags (tag_id, account_id);

COMMENT ON TABLE user_excluded_tags IS
    '나만 보는 피하고 싶은 조건(VISIT 태그 중 visit_role이 AVOID·BOTH인 것, 최대 10개). '
    '공개 기록을 남긴 맛객 3명 이상 중 3분의 2 이상이 같은 조건을 고른 맛집은 발견·피드·스토리·맛객 프로필에서 뺀다(place 모듈 AvoidedPlaces). '
    '내가 기록·하트·다녀온 곳은 빼지 않는다. 다른 사용자에게 보이지 않는다.';
COMMENT ON COLUMN user_excluded_tags.account_id IS '사용자 계정 UUID.';
COMMENT ON COLUMN user_excluded_tags.tag_id IS '피하고 싶은 조건으로 고른 SMALLINT 태그 번호.';

-- 사용자의 취향 태그·매장 이용 정보 제안과 검토 결과
CREATE TABLE taste_tag_requests (
    request_id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES user_profiles (account_id),
    tag_name VARCHAR(30) NOT NULL,
    request_rsn VARCHAR(300),
    request_st VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    reviewer_id UUID,
    review_note VARCHAR(300),
    review_dt TIMESTAMPTZ,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    tag_group VARCHAR(20) NOT NULL,
    request_type VARCHAR(20) NOT NULL DEFAULT 'TAG',
    CONSTRAINT ck_taste_tag_requests_name CHECK (length(btrim(tag_name)) > 0),
    CONSTRAINT ck_taste_tag_requests_status CHECK (request_st IN ('PENDING', 'APPROVED', 'REJECTED')),
    CONSTRAINT ck_taste_tag_requests_group
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION', 'VISIT')),
    CONSTRAINT ck_taste_tag_requests_type CHECK (request_type IN ('TAG', 'PLACE_INFO'))
);

-- 내 제안 목록과 관리자 검토 대기열
CREATE INDEX idx_taste_tag_requests_account_date ON taste_tag_requests (account_id, reg_dt DESC);
CREATE INDEX idx_taste_tag_requests_review_queue ON taste_tag_requests (request_st, reg_dt);
-- 검토 대기 중인 같은 이름의 제안은 한 사람이 종류마다 한 건만 둡니다.
CREATE UNIQUE INDEX uk_taste_tag_requests_pending
    ON taste_tag_requests (account_id, request_type, lower(tag_name)) WHERE request_st = 'PENDING';

COMMENT ON TABLE taste_tag_requests IS '사용자의 취향 태그·매장 이용 정보 제안과 관리자 검토 결과.';
COMMENT ON COLUMN taste_tag_requests.request_id IS '태그 요청 식별자.';
COMMENT ON COLUMN taste_tag_requests.account_id IS '요청한 사용자 계정 UUID.';
COMMENT ON COLUMN taste_tag_requests.tag_name IS '제안한 태그 이름(TAG) 또는 매장 이용 정보 이름(PLACE_INFO).';
COMMENT ON COLUMN taste_tag_requests.request_rsn IS '제안 이유(선택). 관리자 검토에 쓰고, 내 제안 자세히 보기에도 보여 준다.';
COMMENT ON COLUMN taste_tag_requests.request_st IS '검토 상태: PENDING(검토 대기), APPROVED(반영), REJECTED(미반영).';
COMMENT ON COLUMN taste_tag_requests.reviewer_id IS
    '검토한 관리자 계정 UUID. 다공 공통 관리자(dagong-admin)로 검토할 때 채운다(지금은 비어 있음).';
COMMENT ON COLUMN taste_tag_requests.review_note IS
    '검토 결과 안내 문구. 다공 공통 관리자(dagong-admin)로 검토할 때 채운다(지금은 비어 있음).';
COMMENT ON COLUMN taste_tag_requests.review_dt IS
    '관리자가 검토한 시각. 다공 공통 관리자(dagong-admin)로 검토할 때 채운다(지금은 비어 있음).';
COMMENT ON COLUMN taste_tag_requests.reg_dt IS '요청 접수 시각.';
COMMENT ON COLUMN taste_tag_requests.tag_group IS '사용자가 제안한 태그가 속할 분류(taste_tags.tag_group과 같은 값).';
COMMENT ON COLUMN taste_tag_requests.request_type IS '제안 종류: TAG(취향 태그), PLACE_INFO(매장 이용 정보).';

-- 사용자와 맛객 사이의 현재 구독 관계(같은 맛객과는 한 행을 다시 씀)
CREATE TABLE user_subscriptions (
    subscription_id UUID PRIMARY KEY,
    subscriber_id UUID NOT NULL,
    target_account_id UUID NOT NULL,
    subscription_st VARCHAR(8) NOT NULL DEFAULT 'ACTIVE',
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    subscription_type VARCHAR(4) NOT NULL DEFAULT 'FREE',
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    free_after_end BOOLEAN NOT NULL DEFAULT FALSE,
    started_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_user_subscriptions_pair UNIQUE (subscriber_id, target_account_id),
    CONSTRAINT ck_user_subscriptions_not_self CHECK (subscriber_id <> target_account_id),
    CONSTRAINT ck_user_subscriptions_status CHECK (subscription_st IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT ck_user_subscriptions_type CHECK (subscription_type IN ('FREE', 'PAID')),
    -- 무료 구독은 늘 자동 연장·무료 전환 없음이고, 자동 연장과 무료 전환은 함께 켜지 않습니다.
    CONSTRAINT ck_user_subscriptions_renewal
        CHECK ((subscription_type = 'PAID' OR (auto_renew AND NOT free_after_end)) AND NOT (auto_renew AND free_after_end))
);

-- 구독자·구독 중 목록과 활성 구독 수
CREATE INDEX idx_user_subscriptions_target_status
    ON user_subscriptions (target_account_id, subscription_st, started_dt DESC);
CREATE INDEX idx_user_subscriptions_subscriber_status
    ON user_subscriptions (subscriber_id, subscription_st, started_dt DESC);
-- 무료 구독은 한 사람이 한 맛객만, 해지 뒤 무료 전환 예약도 한 건만 둡니다.
CREATE UNIQUE INDEX uk_user_subscriptions_active_free
    ON user_subscriptions (subscriber_id) WHERE subscription_st = 'ACTIVE' AND subscription_type = 'FREE';
CREATE UNIQUE INDEX uk_user_subscriptions_free_after_end ON user_subscriptions (subscriber_id) WHERE free_after_end;

COMMENT ON TABLE user_subscriptions IS '사용자와 맛객 사이의 현재 구독 상태.';
COMMENT ON COLUMN user_subscriptions.subscription_id IS '구독 관계 UUID.';
COMMENT ON COLUMN user_subscriptions.subscriber_id IS '구독을 신청한 공통 계정 UUID.';
COMMENT ON COLUMN user_subscriptions.target_account_id IS '구독 대상 맛객의 공통 계정 UUID.';
COMMENT ON COLUMN user_subscriptions.subscription_st IS
    '구독 상태: ACTIVE(이용 중), INACTIVE(취소·만료). 다시 구독하면 같은 행을 ACTIVE로 되돌린다.';
COMMENT ON COLUMN user_subscriptions.reg_dt IS '같은 맛객과의 구독 관계 행을 처음 만든 시각. 다시 구독해도 바뀌지 않는다.';
COMMENT ON COLUMN user_subscriptions.upd_dt IS '관계 수정 시각.';
COMMENT ON COLUMN user_subscriptions.subscription_type IS '현재 구독 종류: FREE(무료, 한 사람이 한 맛객만), PAID(유료).';
COMMENT ON COLUMN user_subscriptions.auto_renew IS
    '유료 구독 자동 연장: TRUE면 종료일에 같은 개월 수로 다음 회차를 이어 열고, FALSE면 해지 예약(종료일까지 이용 후 끝남). 무료 구독은 늘 TRUE. '
    '결제 연동 전이라 이어 여는 회차는 0원이다(SubscriptionService.renew).';
COMMENT ON COLUMN user_subscriptions.free_after_end IS
    '해지 예약한 유료 구독이 끝나면 무료 구독으로 이어 갈지. '
    '무료 구독은 한 명뿐이라 한 구독자의 구독 중 하나만 TRUE이고, 만료 때 다른 무료 구독이 있으면 그것을 끝내고 바꾼다.';
COMMENT ON COLUMN user_subscriptions.started_dt IS
    '이번 구독을 시작한 시각. 해지 뒤 다시 구독하면 그 시각으로 바뀌고, 무료 · 유료 바꾸기에는 그대로 둔다.';

-- 구독 회차별 기간과 요금 이력
CREATE TABLE user_subscription_history (
    subscription_history_id UUID PRIMARY KEY,
    subscription_id UUID NOT NULL,
    subscription_type VARCHAR(4) NOT NULL,
    term_months SMALLINT,
    period_st VARCHAR(8) NOT NULL DEFAULT 'PENDING',
    price_amt NUMERIC(12, 2) NOT NULL DEFAULT 0,
    start_dt TIMESTAMPTZ,
    end_dt TIMESTAMPTZ,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_subscription_history_subscription
        FOREIGN KEY (subscription_id) REFERENCES user_subscriptions (subscription_id),
    CONSTRAINT ck_subscription_history_type CHECK (subscription_type IN ('FREE', 'PAID')),
    CONSTRAINT ck_subscription_history_term CHECK (
        (subscription_type = 'FREE' AND term_months IS NULL)
        OR (subscription_type = 'PAID' AND term_months IS NOT NULL AND term_months IN (1, 3, 6, 12))
    ),
    CONSTRAINT ck_subscription_history_status
        CHECK (period_st IN ('PENDING', 'ACTIVE', 'EXPIRED', 'CANCELED', 'FAILED')),
    CONSTRAINT ck_subscription_history_price CHECK (price_amt >= 0),
    CONSTRAINT ck_subscription_history_free_price CHECK (subscription_type <> 'FREE' OR price_amt = 0),
    CONSTRAINT ck_subscription_history_free_no_expiry CHECK (subscription_type <> 'FREE' OR end_dt IS NULL),
    CONSTRAINT ck_subscription_history_dates CHECK (start_dt IS NULL OR end_dt IS NULL OR start_dt < end_dt)
);

CREATE INDEX idx_subscription_history_subscription ON user_subscription_history (subscription_id);
-- 만료할 이용 중 회차 찾기
CREATE INDEX idx_subscription_history_active_end ON user_subscription_history (end_dt) WHERE period_st = 'ACTIVE';
-- 한 구독에 이용 중·결제 대기 회차는 각각 한 건만 둡니다.
CREATE UNIQUE INDEX uk_subscription_history_active
    ON user_subscription_history (subscription_id) WHERE period_st = 'ACTIVE';
CREATE UNIQUE INDEX uk_subscription_history_pending
    ON user_subscription_history (subscription_id) WHERE period_st = 'PENDING';

COMMENT ON TABLE user_subscription_history IS '구독 회차별 기간과 요금 이력.';
COMMENT ON COLUMN user_subscription_history.subscription_history_id IS '구독 회차 식별자.';
COMMENT ON COLUMN user_subscription_history.subscription_id IS '사용자와 맛객의 구독 관계 식별자.';
COMMENT ON COLUMN user_subscription_history.subscription_type IS '이 회차의 구독 종류: FREE(무료), PAID(유료).';
COMMENT ON COLUMN user_subscription_history.term_months IS '유료 회차의 이용 개월 수(1·3·6·12). 무료 회차는 NULL.';
COMMENT ON COLUMN user_subscription_history.period_st IS
    '회차 상태: PENDING(결제 대기), ACTIVE(이용 중), EXPIRED(기간 만료), CANCELED(취소), FAILED(결제 실패). '
    'PENDING·FAILED는 결제 연동 때 쓴다.';
COMMENT ON COLUMN user_subscription_history.price_amt IS '해당 구독 회차에 청구한 금액. 결제 연동 전이라 지금은 유료 플랜도 0원으로 기록한다.';
COMMENT ON COLUMN user_subscription_history.start_dt IS '구독 회차 시작 시각.';
COMMENT ON COLUMN user_subscription_history.end_dt IS '구독 회차 만료 시각. 무료 구독은 기간이 없어 비어 있을 수 있다.';
COMMENT ON COLUMN user_subscription_history.reg_dt IS '구독 회차 생성 시각.';

-- 사용자별 알림함(90일 보관)
CREATE TABLE user_notifications (
    notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_account_id UUID NOT NULL,
    notification_type VARCHAR(32) NOT NULL,
    title VARCHAR(120) NOT NULL,
    message VARCHAR(500) NOT NULL,
    target_type VARCHAR(24),
    target_id VARCHAR(128),
    event_key VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '90 days',
    CONSTRAINT ck_user_notifications_type
        CHECK (notification_type IN ('PLACE_RECORD_CREATED', 'TASTER_NEW_PLACE', 'NEW_SUBSCRIBER', 'SYSTEM_NOTICE')),
    CONSTRAINT ck_user_notifications_title CHECK (btrim(title) <> ''),
    CONSTRAINT ck_user_notifications_message CHECK (btrim(message) <> ''),
    CONSTRAINT ck_user_notifications_target_type CHECK (target_type IN ('PLACE', 'MY_SUBSCRIBERS')),
    CONSTRAINT ck_user_notifications_target CHECK ((target_type IS NULL) = (target_id IS NULL))
);

-- 알림함 목록과 오래된 알림 정리
CREATE INDEX idx_user_notifications_recipient_created ON user_notifications (recipient_account_id, created_at DESC);
CREATE INDEX idx_user_notifications_expiration ON user_notifications (expires_at);
-- 같은 이벤트가 다시 와도 받는 사람마다 알림은 한 건만 만듭니다.
CREATE UNIQUE INDEX uk_user_notifications_recipient_event ON user_notifications (recipient_account_id, event_key);

COMMENT ON TABLE user_notifications IS
    '사용자별 알림함. 제목과 내용은 발생 시점에 저장해 장소·기록이 지워져도 남고 90일 보관한다. '
    '사용자가 지우면 지우고, 받는 사람이 탈퇴하면 받은 알림을, 구독한 사람이 탈퇴하면 그 사람을 가리키는 새 구독자 알림을 지운다.';
COMMENT ON COLUMN user_notifications.notification_id IS '알림 UUID.';
COMMENT ON COLUMN user_notifications.recipient_account_id IS
    '알림을 받는 공통 계정 ID. 인증 DB의 계정 소유권을 유지하기 위해 외래 키를 두지 않는다.';
COMMENT ON COLUMN user_notifications.notification_type IS
    '알림 종류: PLACE_RECORD_CREATED(내 맛집 등록 완료), TASTER_NEW_PLACE(구독 맛객의 새 공개 기록), NEW_SUBSCRIBER(새 구독자), SYSTEM_NOTICE(운영 안내, 지금은 신고 누적 가림).';
COMMENT ON COLUMN user_notifications.title IS '알림 발생 시점에 저장한 제목 스냅샷.';
COMMENT ON COLUMN user_notifications.message IS '알림 발생 시점에 저장한 안내 내용 스냅샷.';
COMMENT ON COLUMN user_notifications.target_type IS
    '알림을 눌렀을 때 이동할 화면: PLACE(장소 상세), MY_SUBSCRIBERS(내 구독자). 비어 있으면 안내만 하는 알림이다.';
COMMENT ON COLUMN user_notifications.target_id IS
    '이동할 화면의 대상 ID: PLACE는 장소 UUID, MY_SUBSCRIBERS는 구독한 사람의 계정 UUID. target_type과 함께 비운다. '
    '장소가 없어져도 알림은 남기고, 구독한 사람이 탈퇴하면 그 새 구독자 알림은 지운다.';
COMMENT ON COLUMN user_notifications.event_key IS
    '같은 이벤트 재전송으로 알림이 중복 생성되지 않게 하는 식별자(예: 새 기록 알림은 기록 ID). 받는 사람마다 고유하다.';
COMMENT ON COLUMN user_notifications.created_at IS '알림 생성 시각.';
COMMENT ON COLUMN user_notifications.read_at IS '사용자가 알림을 확인한 시각. 읽어도 알림 목록에는 남는다.';
COMMENT ON COLUMN user_notifications.expires_at IS '알림 자동 정리 시각. 기본 보관 기간은 90일.';

-- 계정별 알림 수신 설정(행이 없으면 기본값)
CREATE TABLE user_notification_settings (
    account_id UUID PRIMARY KEY,
    notify_taster_new_place BOOLEAN NOT NULL DEFAULT TRUE,
    notify_new_subscriber BOOLEAN NOT NULL DEFAULT TRUE,
    notify_service_news BOOLEAN NOT NULL DEFAULT FALSE,
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE user_notification_settings IS
    '계정별 알림 수신 설정. 행이 없으면 컬럼 기본값으로 본다. 본인 맛집 등록 완료 알림과 신고 누적으로 가려졌다는 안내(SYSTEM_NOTICE)는 설정과 관계없이 보낸다.';
COMMENT ON COLUMN user_notification_settings.account_id IS
    '설정 소유 공통 계정 ID. 인증 DB의 계정 소유권을 유지하기 위해 외래 키를 두지 않는다.';
COMMENT ON COLUMN user_notification_settings.notify_taster_new_place IS
    '구독 중인 맛객의 새 공개 기록 알림(TASTER_NEW_PLACE) 수신 여부.';
COMMENT ON COLUMN user_notification_settings.notify_new_subscriber IS
    '나를 새로 구독한 사람 알림(NEW_SUBSCRIBER) 수신 여부.';
COMMENT ON COLUMN user_notification_settings.notify_service_news IS '맛다공 소식·이벤트 수신 동의 여부. 아직 보내는 곳은 없다.';
COMMENT ON COLUMN user_notification_settings.upd_dt IS '설정을 마지막으로 바꾼 시각.';

-- 맛객 신고
CREATE TABLE taster_reports (
    report_id UUID PRIMARY KEY,
    target_account_id UUID NOT NULL REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    reporter_account_id UUID NOT NULL,
    reason VARCHAR(30) NOT NULL,
    memo VARCHAR(500) NOT NULL,
    place_id UUID,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_taster_reports_not_self CHECK (target_account_id <> reporter_account_id),
    CONSTRAINT ck_taster_reports_reason CHECK (
        reason IN ('ILLEGAL_PHOTO', 'ADVERTISING', 'ABUSIVE', 'DEFAMATION', 'IMPERSONATION', 'SPAM', 'OTHER')
    ),
    CONSTRAINT ck_taster_reports_memo CHECK (btrim(memo) <> ''),
    CONSTRAINT ck_taster_reports_status CHECK (status IN ('PENDING', 'ACTIONED', 'DISMISSED'))
);

-- 확인 전 신고 모으기. 신고한 사람·맛객마다 확인 전 신고는 한 건만 둡니다.
CREATE INDEX idx_taster_reports_target_pending
    ON taster_reports (target_account_id, reg_dt DESC) WHERE status = 'PENDING';
CREATE UNIQUE INDEX uk_taster_reports_pending
    ON taster_reports (reporter_account_id, target_account_id) WHERE status = 'PENDING';

COMMENT ON TABLE taster_reports IS '맛객 신고. 관리자 확인 전(PENDING) 신고는 신고한 사람·맛객마다 한 건만 둔다.';
COMMENT ON COLUMN taster_reports.report_id IS '신고 UUID.';
COMMENT ON COLUMN taster_reports.target_account_id IS '신고당한 맛객의 공통 계정 ID. 프로필을 지우면(탈퇴) 함께 지운다.';
COMMENT ON COLUMN taster_reports.reporter_account_id IS '신고한 사람의 공통 계정 ID. 탈퇴하면 그 사람이 낸 신고도 지운다.';
COMMENT ON COLUMN taster_reports.reason IS
    '신고 이유: ILLEGAL_PHOTO(불법·음란 사진), ADVERTISING(광고·홍보), ABUSIVE(욕설·불쾌한 표현), DEFAMATION(비방·사실이 아닌 내용), IMPERSONATION(사칭), SPAM(도배), OTHER(기타).';
COMMENT ON COLUMN taster_reports.memo IS '신고한 사람이 덧붙인 설명(500자까지). 운영팀이 확인할 수 있도록 모든 이유에서 꼭 받는다.';
COMMENT ON COLUMN taster_reports.place_id IS
    '맛집 기록에서 신고했을 때 그 장소 UUID(장소 서비스 restaurant_places.place_id). 프로필에서 신고했으면 비어 있다.';
COMMENT ON COLUMN taster_reports.status IS
    '확인 상태: PENDING(확인 전), ACTIONED(제재함), DISMISSED(문제없음). '
    '앱은 PENDING만 만들고, 관리자 화면이 생기기 전까지는 운영자가 DB에서 바꾼다.';
COMMENT ON COLUMN taster_reports.reg_dt IS '신고 접수 시각.';

-- 신고 누적에 따른 맛객 처리 상태(관리자 확인 목록·자동 가림)
CREATE TABLE taster_moderations (
    account_id UUID PRIMARY KEY REFERENCES user_profiles (account_id) ON DELETE CASCADE,
    review_requested_at TIMESTAMPTZ,
    hidden_at TIMESTAMPTZ,
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_taster_moderations_review
    ON taster_moderations (review_requested_at DESC) WHERE review_requested_at IS NOT NULL;
CREATE INDEX idx_taster_moderations_hidden ON taster_moderations (account_id) WHERE hidden_at IS NOT NULL;

COMMENT ON TABLE taster_moderations IS '신고 누적에 따른 맛객 처리 상태. 관리자 확인 목록과 자동 가림을 함께 둔다.';
COMMENT ON COLUMN taster_moderations.account_id IS '처리 대상 맛객의 공통 계정 UUID. 프로필을 지우면 함께 지운다.';
COMMENT ON COLUMN taster_moderations.review_requested_at IS
    '관리자 확인 목록에 오른 시각. 확인 전 신고가 3명 이상이거나 불법·음란 사진 신고가 1건이라도 있으면 채운다.';
COMMENT ON COLUMN taster_moderations.hidden_at IS
    '자동으로 가린 시각. 확인 전 신고가 5명 이상이면 채우고, 다른 맛객에게 프로필·기록·사진을 보이지 않으며 새 기록을 막는다. 가림을 풀 때는 운영자가 DB에서 비운다.';
COMMENT ON COLUMN taster_moderations.upd_dt IS '처리 상태를 마지막으로 바꾼 시각.';

-- Flyway 적용 기록 표 설명(Flyway가 먼저 만든 표에 답니다)
COMMENT ON TABLE flyway_schema_history IS 'Flyway 스키마 변경 적용 이력.';
COMMENT ON COLUMN flyway_schema_history.installed_rank IS '마이그레이션 적용 순서.';
COMMENT ON COLUMN flyway_schema_history.version IS '스키마 버전.';
COMMENT ON COLUMN flyway_schema_history.description IS '변경 내용.';
COMMENT ON COLUMN flyway_schema_history.type IS '마이그레이션 유형.';
COMMENT ON COLUMN flyway_schema_history.script IS '실행한 스크립트 이름.';
COMMENT ON COLUMN flyway_schema_history.checksum IS '스크립트 변경 확인용 체크섬.';
COMMENT ON COLUMN flyway_schema_history.installed_by IS '적용한 DB 계정.';
COMMENT ON COLUMN flyway_schema_history.installed_on IS '적용 시각.';
COMMENT ON COLUMN flyway_schema_history.execution_time IS '실행 시간(밀리초).';
COMMENT ON COLUMN flyway_schema_history.success IS '적용 성공 여부.';
