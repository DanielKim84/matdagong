-- 발견 지도·검색을 서버가 조건대로 20곳씩 나눠 보내기(2026-12-22 점검 3·4번).
-- 그동안은 지도 범위 300곳·검색 100곳까지 모든 기록을 담아 보내고 화면이 거르기·추천순 정렬·대표 맛객 고르기를 했습니다.
-- 이제 장소 DB의 SQL이 추천순(믿고 가는 맛객 → 구독 → 취향 맞음)과 대표 맛객을 정하므로, 맛객 취향 %에 필요한 프로필 취향 태그를
-- 장소 DB에도 둡니다. 원본은 커뮤니티 DB user_profile_tags이고 DB가 달라 조인할 수 없어, 커뮤니티 모듈이 프로필을 저장할 때 그
-- 계정 줄을 바꾸고(PlaceDirectory.saveProfileTags) 서버를 켤 때·매일 새벽·관리자가 태그 분류를 옮길 때 통째로 맞춥니다
-- (PlaceDirectory.replaceProfileTags, 커뮤니티 ProfileTagSync).

CREATE TABLE taster_profile_tags (
    account_id UUID NOT NULL,
    tag_id SMALLINT NOT NULL,
    tag_group VARCHAR(20) NOT NULL,
    PRIMARY KEY (account_id, tag_id)
);

COMMENT ON TABLE taster_profile_tags IS
    '맛객 프로필 취향 태그의 장소 DB 복사본(원본 커뮤니티 DB user_profile_tags). 발견 목록·지도 핀·내 장소 대표 맛객의 취향 %를 장소 '
    'SQL 안에서 계산하려고 둔다(공통 TrustFormula, 장소 TasterAffinity). 커뮤니티 모듈이 프로필 저장 때 그 계정 줄을, 서버를 켤 때·매일 '
    '새벽·태그 분류를 옮길 때 전체를 다시 적는다(ProfileTagSync). 탈퇴하면 장소 DB 계정 데이터와 함께 지운다(AccountDataService).';
COMMENT ON COLUMN taster_profile_tags.account_id IS '맛객 계정 UUID(커뮤니티 DB user_profiles.account_id, DB 사이 FK 없음).';
COMMENT ON COLUMN taster_profile_tags.tag_id IS '고른 취향 태그 번호(커뮤니티 DB taste_tags.tag_id).';
COMMENT ON COLUMN taster_profile_tags.tag_group IS '그 태그의 분류(taste_tags.tag_group). 취향 %는 분류마다 겹친 비율을 평균한다.';

-- 발견 검색: 띄어 쓴 낱말마다 가게 이름·분류·주소를 이은 글에 들어 있는지 ILIKE로 찾습니다(PlaceDiscoverService). 앞뒤 %가 붙은
-- ILIKE는 B-tree 색인을 못 써서 장소가 늘면 모든 줄을 훑으므로 trigram GIN 색인을 둡니다. 세 글자 미만 낱말(한글 두 글자 "국밥" 등)은
-- trigram이 없어 색인을 못 쓰고 지금처럼 훑습니다. 확장 기능은 public에 두고 연산자 클래스를 public으로 적어, 테스트처럼 search_path가
-- 다른 스키마여도 같은 확장 하나를 씁니다.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE INDEX idx_restaurant_places_search_trgm
    ON restaurant_places USING gin ((place_name || ' ' || category || ' ' || address) public.gin_trgm_ops);
