-- 2026-12-16 운영 전 버전 초기화: 그동안의 V1~V34를 합친 최초 구조. 이후 작은 변경은 V1_1, V1_2…, 큰 변경은 V2로 올립니다.
-- 장소 서비스 DB: 가게 기본 정보, 맛객 기록(메뉴·태그·매장 이용 조건·사진), 빠른 저장, 하트·별로였어요·다녀온 곳·최근 본 곳, 정보 제보.
-- 사용자 ID(account_id)는 dagong-auth 공통 계정 UUID이고, 인증 DB와는 서비스가 달라 외래 키를 두지 않습니다.

-- 가게 기본 정보: 지도 제공자 장소 ID 기준으로 하나만 두고 여러 맛객의 기록·하트가 함께 가리킵니다.
CREATE TABLE restaurant_places (
    place_id UUID PRIMARY KEY,
    provider_place_id VARCHAR(80) NOT NULL,
    place_name VARCHAR(120) NOT NULL,
    category VARCHAR(120) NOT NULL,
    address VARCHAR(300) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    provider_phone VARCHAR(40),
    provider_url VARCHAR(500),
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    provider_code VARCHAR(20) NOT NULL DEFAULT 'KAKAO',
    road_address VARCHAR(300),
    lot_address VARCHAR(300),
    CONSTRAINT uk_restaurant_places_provider_id UNIQUE (provider_code, provider_place_id),
    CONSTRAINT ck_restaurant_places_latitude CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_restaurant_places_longitude CHECK (longitude BETWEEN -180 AND 180)
);

-- 발견 지도: 지금 보이는 위·경도 범위 안의 장소만 읽습니다.
CREATE INDEX idx_restaurant_places_lat_lng ON restaurant_places(latitude, longitude);

COMMENT ON TABLE restaurant_places IS
    '지도 제공자 장소 ID(provider_code, provider_place_id) 기준으로 하나만 둔 맛집·카페 기본 정보. 여러 맛객의 기록·하트가 함께 가리킨다.';
COMMENT ON COLUMN restaurant_places.place_id IS '맛다공 장소 ID. 화면과 API가 쓰는 장소 ID이고 하트·다녀온 곳·최근 본 곳·제보가 가리킨다.';
COMMENT ON COLUMN restaurant_places.provider_place_id IS '해당 지도 제공자 안에서 장소를 식별하는 원본 ID.';
COMMENT ON COLUMN restaurant_places.place_name IS '가게 이름. 카카오에서 확인한 값일 때만 갱신한다.';
COMMENT ON COLUMN restaurant_places.category IS
    '가게 분류. 제공처가 준 글자 그대로(카카오 "음식점 > 한식 > 국밥") 저장하고 화면에서만 줄인다. 처음 저장한 값을 유지한다.';
COMMENT ON COLUMN restaurant_places.address IS '대표 주소(도로명 주소가 있으면 도로명, 없으면 지번).';
COMMENT ON COLUMN restaurant_places.latitude IS '가게 위도. 다녀온 곳 확인(기기 1km 안)에 쓴다.';
COMMENT ON COLUMN restaurant_places.longitude IS '가게 경도. 다녀온 곳 확인(기기 1km 안)에 쓴다.';
COMMENT ON COLUMN restaurant_places.provider_phone IS '지도 제공자가 알려 준 전화번호.';
COMMENT ON COLUMN restaurant_places.provider_url IS '지도 제공자 장소 페이지 주소(카카오 place.map.kakao.com 형식만 저장).';
COMMENT ON COLUMN restaurant_places.reg_dt IS '가게 행을 처음 만든 시각.';
COMMENT ON COLUMN restaurant_places.upd_dt IS '카카오에서 확인한 값으로 기본 정보를 마지막으로 갱신한 시각.';
COMMENT ON COLUMN restaurant_places.provider_code IS '원본 지도 제공자 코드. 지금은 KAKAO만 쓴다.';
COMMENT ON COLUMN restaurant_places.road_address IS '지도 제공자가 제공한 도로명 주소.';
COMMENT ON COLUMN restaurant_places.lot_address IS '지도 제공자가 제공한 지번 주소.';

-- 맛객 기록: 한 계정은 가게 하나에 기록 하나만 둡니다. 추천 이유는 "한 줄 추천(30자) + 줄바꿈 + 자세한 이야기(300자)" 한 칸입니다
-- (화면 recordModel HEADLINE_MAX · DETAIL_MAX, 서버 CreatePlaceRecordRequest.reason 최대 331자와 같게).
CREATE TABLE restaurant_records (
    record_id UUID PRIMARY KEY,
    place_id UUID NOT NULL REFERENCES restaurant_places(place_id),
    account_id UUID NOT NULL,
    author_name VARCHAR(30) NOT NULL,
    reason VARCHAR(331) NOT NULL,
    visibility VARCHAR(8) NOT NULL DEFAULT 'PRIVATE',
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    first_published_at TIMESTAMPTZ,
    edited_at TIMESTAMPTZ,
    CONSTRAINT uk_restaurant_records_owner_place UNIQUE (account_id, place_id),
    CONSTRAINT ck_restaurant_records_visibility CHECK (visibility IN ('PRIVATE', 'PUBLIC'))
);

CREATE INDEX idx_restaurant_records_place_visibility ON restaurant_records(place_id, visibility, reg_dt DESC);
-- 피드: 공개 기록을 최신순(남긴 시각, 기록 ID)으로 한 묶음씩 읽습니다(PlaceBrowseService).
CREATE INDEX idx_restaurant_records_public_recent
    ON restaurant_records(reg_dt DESC, record_id DESC)
    WHERE visibility = 'PUBLIC';

COMMENT ON TABLE restaurant_records IS '맛객이 장소마다 남긴 추천 이유와 공개 범위.';
COMMENT ON COLUMN restaurant_records.record_id IS '기록 식별자. 메뉴·태그·매장 이용 조건·사진이 가리킨다.';
COMMENT ON COLUMN restaurant_records.place_id IS '기록한 가게(restaurant_places). 한 계정은 가게 하나에 기록 하나만 둔다.';
COMMENT ON COLUMN restaurant_records.account_id IS 'dagong-auth 공통 계정 UUID. 인증 DB와 서비스 간 외래 키는 두지 않는다.';
COMMENT ON COLUMN restaurant_records.author_name IS
    '기록을 저장할 때의 커뮤니티 닉네임. 기록을 다시 저장할 때만 바뀌고, 화면은 커뮤니티 프로필의 지금 닉네임을 먼저 쓴다.';
COMMENT ON COLUMN restaurant_records.reason IS
    '추천 이유(5~331자). 첫 줄이 한 줄 추천(5~30자, 꼭 남김), 나머지가 자세한 이야기(300자까지)이고 줄바꿈 하나로 잇는다.';
COMMENT ON COLUMN restaurant_records.visibility IS '기록 공개 범위: PRIVATE는 본인만, PUBLIC은 다른 사용자에게 공개.';
COMMENT ON COLUMN restaurant_records.reg_dt IS '기록을 처음 남긴 시각. 피드 최신순과 기록 일기 달력에 쓴다.';
COMMENT ON COLUMN restaurant_records.upd_dt IS '기록 내용이나 공개 범위를 마지막으로 바꾼 시각.';
COMMENT ON COLUMN restaurant_records.first_published_at IS
    '처음 공개된 시각. 이때 한 번만 구독자에게 새 기록 알림을 보내고, 나만 보기로 바꿨다 다시 공개해도 비우지 않음(PlaceRecordService)';
COMMENT ON COLUMN restaurant_records.edited_at IS
    '기록 내용(글·메뉴·태그·사진)을 마지막으로 고친 시각. 피드 카드 "수정됨"에 씀. 공개 범위만 바꾼 것은 넣지 않음';

-- 기록의 대표 메뉴: 이름 · 가격 · 사진을 함께 남깁니다(서버 MenuInput, 화면 recordValidation menuStepError).
CREATE TABLE restaurant_record_menus (
    menu_id UUID PRIMARY KEY,
    record_id UUID NOT NULL REFERENCES restaurant_records(record_id) ON DELETE CASCADE,
    menu_name VARCHAR(60) NOT NULL,
    price_amt INTEGER NOT NULL,
    sort_no SMALLINT NOT NULL,
    photo_data BYTEA NOT NULL,
    photo_mime_type VARCHAR(40) NOT NULL,
    checked_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_restaurant_record_menus_order UNIQUE (record_id, sort_no),
    CONSTRAINT ck_restaurant_record_menus_price CHECK (price_amt >= 0),
    CONSTRAINT ck_restaurant_record_menus_photo_mime
        CHECK (photo_mime_type IN ('image/jpeg', 'image/png', 'image/webp'))
);

COMMENT ON TABLE restaurant_record_menus IS '맛객 기록의 대표 메뉴. 이름 · 가격 · 사진을 함께 남긴다(최대 5개).';
COMMENT ON COLUMN restaurant_record_menus.menu_id IS '메뉴 식별자. 메뉴 사진 주소(/media/place-menu-photos/{menu_id})에 쓴다.';
COMMENT ON COLUMN restaurant_record_menus.record_id IS '메뉴를 남긴 기록.';
COMMENT ON COLUMN restaurant_record_menus.menu_name IS '추천 메뉴 이름. 화면·서버 검증은 30자까지이고 칼럼 길이(60)는 저장 상한이다.';
COMMENT ON COLUMN restaurant_record_menus.price_amt IS '메뉴 가격(원). 이름 · 사진과 함께 꼭 남긴다.';
COMMENT ON COLUMN restaurant_record_menus.sort_no IS '기록 안의 메뉴 순서(0부터).';
COMMENT ON COLUMN restaurant_record_menus.photo_data IS '메뉴 사진 파일 데이터(메뉴마다 한 장, 꼭 있음).';
COMMENT ON COLUMN restaurant_record_menus.photo_mime_type IS '메뉴 사진 형식(image/jpeg, image/png, image/webp).';
COMMENT ON COLUMN restaurant_record_menus.checked_dt IS
    '맛객이 이 메뉴의 이름·가격을 적은 시각. 새로 넣거나 이름·가격이 바뀔 때만 바뀐다(순서·사진·공개 설정 변경은 그대로). '
    '맛집 상세 대표 메뉴의 "N개월 전 기록"에 쓴다.';

-- 기록의 취향 태그: 이름은 커뮤니티 태그 사전(taste_tags)과 같고, 분류는 서버가 저장할 때 늘 넣습니다(기본값 없음).
CREATE TABLE restaurant_record_tags (
    record_id UUID NOT NULL REFERENCES restaurant_records(record_id) ON DELETE CASCADE,
    tag_name VARCHAR(40) NOT NULL,
    tag_group VARCHAR(20) NOT NULL,
    PRIMARY KEY (record_id, tag_name),
    CONSTRAINT ck_restaurant_record_tags_group
        CHECK (tag_group IN ('CUISINE', 'TASTE', 'CAFE', 'TRAVEL', 'MOOD', 'OCCASION'))
);

COMMENT ON TABLE restaurant_record_tags IS
    '맛객이 기록에 고른 취향 태그(음식 종류·맛·카페·디저트·여행·분위기·"누구와·언제"). 매장 이용 조건은 restaurant_record_visit_conditions에 따로 둔다.';
COMMENT ON COLUMN restaurant_record_tags.record_id IS '태그를 고른 기록.';
COMMENT ON COLUMN restaurant_record_tags.tag_name IS
    '태그 이름. 화면이 커뮤니티 태그 사전(taste_tags.tag_name)에서 고른 이름을 그대로 저장한다(서버는 분류만 확인).';
COMMENT ON COLUMN restaurant_record_tags.tag_group IS
    '기록 태그 분류(커뮤니티 taste_tags.tag_group과 같은 값, 매장 이용 VISIT은 restaurant_record_visit_conditions에 따로 저장): '
    'CUISINE(음식 종류), TASTE(맛·특징), CAFE(카페·디저트), TRAVEL(여행·나들이), MOOD(뷰·분위기), OCCASION(누구와·언제).';

-- 기록의 매장 이용 조건: 이름은 DB CHECK로 묶지 않고 장소 서비스(PlaceRecordModels.VISIT_CONDITIONS)가 검사합니다.
-- 이름 목록은 커뮤니티 태그 사전·화면과 함께 바뀌므로 CHECK로 두면 바꿀 때마다 마이그레이션이 필요하고,
-- 어긋난 요청이 한국어 400 대신 500(제약 위반)으로 끝나기 때문입니다.
CREATE TABLE restaurant_record_visit_conditions (
    record_id UUID NOT NULL REFERENCES restaurant_records(record_id) ON DELETE CASCADE,
    condition_name VARCHAR(40) NOT NULL,
    PRIMARY KEY (record_id, condition_name)
);

COMMENT ON TABLE restaurant_record_visit_conditions IS
    '직접 방문해 확인한 맛집의 매장 이용 조건. 이름은 커뮤니티 태그 사전의 매장 이용(VISIT) 태그와 같고, '
    '장소 서비스가 저장 전에 정해진 14개 이름(PlaceRecordModels.VISIT_CONDITIONS)인지 검사한다.';
COMMENT ON COLUMN restaurant_record_visit_conditions.record_id IS '조건을 남긴 기록.';
COMMENT ON COLUMN restaurant_record_visit_conditions.condition_name IS '매장 이용 조건 이름(예: 주차 편리, 웨이팅 있는 곳).';

-- 기록 사진: 첫 사진이 대표 사진입니다.
CREATE TABLE restaurant_record_photos (
    photo_id UUID PRIMARY KEY,
    record_id UUID NOT NULL REFERENCES restaurant_records(record_id) ON DELETE CASCADE,
    photo_data BYTEA NOT NULL,
    mime_type VARCHAR(40) NOT NULL,
    sort_no SMALLINT NOT NULL,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_restaurant_record_photos_order UNIQUE (record_id, sort_no),
    CONSTRAINT ck_restaurant_record_photos_mime CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp'))
);

COMMENT ON TABLE restaurant_record_photos IS '맛객 기록에 등록한 이미지 파일과 표시 순서.';
COMMENT ON COLUMN restaurant_record_photos.photo_id IS '사진 식별자. 기록 사진 주소(/media/place-record-photos/{photo_id})에 쓴다.';
COMMENT ON COLUMN restaurant_record_photos.record_id IS '사진을 올린 기록.';
COMMENT ON COLUMN restaurant_record_photos.photo_data IS
    '기록 사진 바이너리(JPEG/PNG/WEBP). 화면이 긴 변 960px 이하로 줄여 올리고, 서버는 한 장 5MB, 한 번 저장할 때 새로 올린 기록·메뉴 사진 합계 20MB까지 받는다.';
COMMENT ON COLUMN restaurant_record_photos.mime_type IS '사진 형식(image/jpeg, image/png, image/webp).';
COMMENT ON COLUMN restaurant_record_photos.sort_no IS '기록 안의 사진 순서(0부터). 첫 사진이 대표 사진이다.';
COMMENT ON COLUMN restaurant_record_photos.reg_dt IS '사진을 올린 시각.';

-- 빠른 저장: 장소만 먼저 담고 나중에 기록을 이어 씁니다. 한 계정이 한 가게를 한 번만 담으므로 (계정, 제공자, 제공자 장소 ID)가 기본 키입니다.
CREATE TABLE place_quick_drafts (
    account_id UUID NOT NULL,
    provider_place_id VARCHAR(80) NOT NULL,
    place_name VARCHAR(120) NOT NULL,
    category VARCHAR(200),
    address VARCHAR(300) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    provider_phone VARCHAR(40),
    provider_url VARCHAR(500),
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    provider_code VARCHAR(20) NOT NULL DEFAULT 'KAKAO',
    road_address VARCHAR(300),
    lot_address VARCHAR(300),
    CONSTRAINT place_quick_drafts_pkey PRIMARY KEY (account_id, provider_code, provider_place_id),
    CONSTRAINT ck_place_quick_drafts_latitude CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_place_quick_drafts_longitude CHECK (longitude BETWEEN -180 AND 180)
);

CREATE INDEX idx_place_quick_drafts_account_date ON place_quick_drafts(account_id, reg_dt DESC);

COMMENT ON TABLE place_quick_drafts IS
    '가게 1km 안에서 장소만 먼저 저장하고 나중에 맛집 기록을 이어 쓰는 목록. 저장하면 다녀온 곳(user_place_visits)에도 남고, '
    '기록을 완성하면 이 목록에서 빠진다.';
COMMENT ON COLUMN place_quick_drafts.account_id IS '임시 장소를 저장한 공통 사용자 UUID.';
COMMENT ON COLUMN place_quick_drafts.provider_place_id IS '제공자별 원본 장소 ID.';
COMMENT ON COLUMN place_quick_drafts.place_name IS '장소 검색 결과의 상호명.';
COMMENT ON COLUMN place_quick_drafts.category IS
    '빠른 저장한 가게 분류. 제공처가 준 글자 그대로(200자까지). 가게 행(restaurant_places.category, 120자)으로 옮길 때는 120자로 자른다.';
COMMENT ON COLUMN place_quick_drafts.address IS '장소 검색 결과 주소.';
COMMENT ON COLUMN place_quick_drafts.latitude IS '장소 위도.';
COMMENT ON COLUMN place_quick_drafts.longitude IS '장소 경도.';
COMMENT ON COLUMN place_quick_drafts.provider_phone IS '장소 정보 제공자의 전화번호.';
COMMENT ON COLUMN place_quick_drafts.provider_url IS '장소 정보 제공자의 상세 페이지 주소.';
COMMENT ON COLUMN place_quick_drafts.reg_dt IS '임시 장소를 저장한 시각.';
COMMENT ON COLUMN place_quick_drafts.provider_code IS '임시 장소 원본 지도 제공자 코드.';
COMMENT ON COLUMN place_quick_drafts.road_address IS '검색 결과의 도로명 주소.';
COMMENT ON COLUMN place_quick_drafts.lot_address IS '검색 결과의 지번 주소.';

-- 하트(가볼 곳): 내가 기록한 장소, 같은 장소의 별로였던 곳과는 겹치지 않게 서비스가 지웁니다.
-- 가게 행은 지우는 경로가 없어 장소 외래 키에는 ON DELETE 동작을 두지 않습니다(아래 별로였어요·다녀온 곳·최근 본 곳·제보도 같음).
CREATE TABLE user_place_likes (
    account_id UUID NOT NULL,
    place_id UUID NOT NULL,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, place_id),
    CONSTRAINT fk_user_place_likes_place FOREIGN KEY (place_id) REFERENCES restaurant_places(place_id)
);

COMMENT ON TABLE user_place_likes IS
    '하트 목록(가볼 곳). 내가 기록한 장소, 같은 장소의 별로였던 곳(user_place_dislikes)과는 겹치지 않는다. 하트를 풀면 행을 지운다.';
COMMENT ON COLUMN user_place_likes.account_id IS '하트한 공통 사용자 UUID.';
COMMENT ON COLUMN user_place_likes.place_id IS '하트한 장소(restaurant_places.place_id).';
COMMENT ON COLUMN user_place_likes.reg_dt IS '하트한 시각. 하트 목록은 최신순이다.';

-- 별로였어요: 지도 마커에서만 빠지고, 같은 맛집을 인정한 맛객과의 경험 신뢰에서 엇갈림으로 셉니다.
CREATE TABLE user_place_dislikes (
    account_id UUID NOT NULL,
    place_id UUID NOT NULL,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, place_id),
    CONSTRAINT fk_user_place_dislikes_place FOREIGN KEY (place_id) REFERENCES restaurant_places(place_id)
);

CREATE INDEX idx_user_place_dislikes_place ON user_place_dislikes(place_id);

COMMENT ON TABLE user_place_dislikes IS
    '직접 다녀왔지만 별로였던 장소(하트를 풀 때 ''다녀왔는데 별로였어요''를 고른 곳). 남길 때 방문 근거가 있거나 기기가 가게 1km 안이어야 하고, '
    '같은 장소의 하트는 지운다. 발견·내 지도의 지도 마커에서만 빠지고 피드·스토리·맛객 프로필에는 그대로 보이며 맛집 상세에 별로였어요 뱃지가 붙는다. '
    '같은 맛집을 인정한 맛객과의 경험 신뢰에서는 엇갈림으로 센다.';
COMMENT ON COLUMN user_place_dislikes.account_id IS '별로였다고 남긴 공통 사용자 UUID.';
COMMENT ON COLUMN user_place_dislikes.place_id IS '별로였다고 남긴 장소(restaurant_places.place_id).';
COMMENT ON COLUMN user_place_dislikes.reg_dt IS '별로였다고 남긴 시각.';

-- 다녀온 곳: 빠른 저장했거나 기록한 적이 있는 장소입니다. 서버는 QUICK_SAVE·RECORD만 씁니다(PlaceVisitService.VisitSource).
CREATE TABLE user_place_visits (
    account_id UUID NOT NULL,
    place_id UUID NOT NULL,
    visit_source VARCHAR(12) NOT NULL,
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, place_id),
    CONSTRAINT fk_user_place_visits_place FOREIGN KEY (place_id) REFERENCES restaurant_places(place_id),
    CONSTRAINT ck_user_place_visits_source CHECK (visit_source IN ('QUICK_SAVE', 'RECORD'))
);

CREATE INDEX idx_user_place_visits_account_date ON user_place_visits(account_id, reg_dt DESC);

COMMENT ON TABLE user_place_visits IS
    '사용자가 직접 다녀온 장소(빠른 저장·기록). 기록을 지워도 남아 내 지도의 다녀온 곳에 보이고, 위치 확인 없이 언제든 기록할 수 있다. '
    '만족했는지는 알 수 없어 맛객 경험 신뢰에는 세지 않는다.';
COMMENT ON COLUMN user_place_visits.account_id IS '다녀온 공통 사용자 UUID.';
COMMENT ON COLUMN user_place_visits.place_id IS '다녀온 장소(restaurant_places.place_id).';
COMMENT ON COLUMN user_place_visits.visit_source IS
    '다녀온 근거: QUICK_SAVE는 빠른 저장(빠른 저장을 지우면 함께 빠짐), RECORD는 기록한 적 있음(기록을 지워도 남고 빠른 저장이 덮지 않음).';
COMMENT ON COLUMN user_place_visits.reg_dt IS '처음 다녀온 곳이 된 시각.';

-- 최근 본 곳: 15일·최대 30곳까지 보여 주고(RecentPlaceService), 지난 행은 그 사람이 다음에 볼 때 지웁니다.
CREATE TABLE user_recent_places (
    account_id UUID NOT NULL,
    place_id UUID NOT NULL,
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, place_id),
    CONSTRAINT fk_user_recent_places_place FOREIGN KEY (place_id) REFERENCES restaurant_places(place_id)
);

CREATE INDEX idx_user_recent_places_account_viewed ON user_recent_places(account_id, viewed_at DESC);

COMMENT ON TABLE user_recent_places IS '사용자별 최근 본 맛집. 상세 화면을 연 시각 기준 15일간, 최근 30곳까지 표시한다.';
COMMENT ON COLUMN user_recent_places.account_id IS '맛집 상세를 연 공통 사용자 UUID.';
COMMENT ON COLUMN user_recent_places.place_id IS '최근 본 장소(restaurant_places.place_id).';
COMMENT ON COLUMN user_recent_places.viewed_at IS '마지막으로 맛집 상세를 연 시각. 15일이 지나면 목록에서 빠지고, 그 사람이 다음에 볼 때 지운다.';

-- 정보 제보: 가게 이름·주소·전화번호·위치가 틀렸거나 폐업한 곳을 알려 줍니다. 기타(OTHER)는 설명을 꼭 받습니다(PlaceReportService).
CREATE TABLE place_reports (
    report_id UUID PRIMARY KEY,
    place_id UUID NOT NULL,
    account_id UUID NOT NULL,
    reason VARCHAR(30) NOT NULL,
    memo VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'RECEIVED',
    reg_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_place_reports_place FOREIGN KEY (place_id) REFERENCES restaurant_places(place_id),
    CONSTRAINT ck_place_reports_reason
        CHECK (reason IN ('CLOSED', 'WRONG_NAME', 'WRONG_ADDRESS', 'WRONG_PHONE', 'WRONG_LOCATION', 'OTHER')),
    CONSTRAINT ck_place_reports_status CHECK (status IN ('RECEIVED', 'APPLIED', 'REJECTED')),
    CONSTRAINT ck_place_reports_other_memo CHECK (reason <> 'OTHER' OR memo IS NOT NULL)
);

-- 같은 사람이 같은 곳을 같은 이유로 확인 전에 거듭 제보하면 한 건으로 봅니다.
CREATE UNIQUE INDEX uk_place_reports_pending ON place_reports(account_id, place_id, reason) WHERE status = 'RECEIVED';
CREATE INDEX idx_place_reports_status ON place_reports(status, reg_dt DESC);

COMMENT ON TABLE place_reports IS '맛집 기본 정보 오류·폐업 제보. 관리자 처리는 다공 공통 관리자(dagong-admin)를 붙일 때 만든다.';
COMMENT ON COLUMN place_reports.report_id IS '제보 식별자.';
COMMENT ON COLUMN place_reports.place_id IS '제보한 장소(restaurant_places.place_id).';
COMMENT ON COLUMN place_reports.account_id IS '제보한 공통 사용자 UUID.';
COMMENT ON COLUMN place_reports.reason IS
    '제보 이유: CLOSED(폐업), WRONG_NAME(가게 이름), WRONG_ADDRESS(주소), WRONG_PHONE(전화번호), WRONG_LOCATION(지도 위치), OTHER(기타).';
COMMENT ON COLUMN place_reports.memo IS '사용자가 덧붙인 설명. 기타(OTHER)일 때는 꼭 받는다.';
COMMENT ON COLUMN place_reports.status IS
    '확인 상태: RECEIVED(접수), APPLIED(반영), REJECTED(반영 안 함). 관리자 처리 전이라 지금은 RECEIVED만 쓴다.';
COMMENT ON COLUMN place_reports.reg_dt IS '제보한 시각.';
COMMENT ON INDEX idx_place_reports_status IS
    '확인 상태별 최신 제보 목록용. 제보를 확인·반영하는 관리자 화면(아직 없음)이 쓸 색인으로, 그때까지는 운영자가 DB에서 조회한다.';

-- Flyway 적용 기록: 커뮤니티 DB처럼 DB 도구에서 역할을 바로 확인할 수 있게 설명합니다.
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
