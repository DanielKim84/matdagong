-- 맛객 신뢰 재료를 저장할 때 갱신해 두기(2026-12-18 점검 8번).
-- 그동안은 맛객 목록을 열 때마다 내가 기록·별로였다고 남긴 모든 맛집의 다른 계정 기록과 태그를 다시 읽어 신뢰 재료를 셌습니다.
-- 이제 기록·별로였어요가 바뀔 때 그 맛집 한 곳의 두 계정 사이 기여를 이 표에 고쳐 두고(TasteTrustService.refresh), 목록은 내 줄만
-- 모아 읽습니다(TasteTrustService.statsFor). 맛객 탭 추천순은 이 값으로 서버 SQL이 정렬합니다(커뮤니티 TasterQuery).

CREATE TABLE taster_trust_places (
    account_id UUID NOT NULL,
    place_id UUID NOT NULL REFERENCES restaurant_places(place_id),
    other_account_id UUID NOT NULL,
    agreed BOOLEAN NOT NULL,
    conflict_count SMALLINT NOT NULL,
    tag_similarity NUMERIC(13, 12),
    upd_dt TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, place_id, other_account_id),
    CONSTRAINT ck_taster_trust_places_other CHECK (other_account_id <> account_id),
    CONSTRAINT ck_taster_trust_places_conflict CHECK (conflict_count BETWEEN 0 AND 2),
    CONSTRAINT ck_taster_trust_places_contribution CHECK (agreed OR conflict_count > 0),
    CONSTRAINT ck_taster_trust_places_similarity
        CHECK (tag_similarity IS NULL OR (agreed AND tag_similarity BETWEEN 0 AND 1))
);

COMMENT ON TABLE taster_trust_places IS
    '두 계정이 같은 맛집에 남긴 반응이 맛객 신뢰 %에 보태는 몫(맛집 한 곳·두 계정 한 쌍마다 한 줄). 어느 쪽에서 읽어도 같도록 '
    '두 방향(account_id→other_account_id, 그 반대)을 모두 둔다. 기록(공개·나만 보기)·별로였어요가 바뀌면 그 계정·맛집의 줄을 '
    '다시 계산해 바꾸고(TasteTrustService.refresh), 탈퇴하면 그 계정이 낀 줄을 지운다. 보탤 몫이 없으면 줄을 두지 않는다.';
COMMENT ON COLUMN taster_trust_places.account_id IS '신뢰를 보는 계정 UUID(커뮤니티 DB user_profiles.account_id, DB 사이 FK 없음).';
COMMENT ON COLUMN taster_trust_places.place_id IS '두 계정이 함께 반응을 남긴 맛집.';
COMMENT ON COLUMN taster_trust_places.other_account_id IS '견주는 상대 계정 UUID.';
COMMENT ON COLUMN taster_trust_places.agreed IS '둘 다 이 맛집에 기록을 남겼는지(함께 인정한 곳).';
COMMENT ON COLUMN taster_trust_places.conflict_count IS
    '엇갈림 수: 한쪽은 기록하고 다른 쪽은 별로였던 곳으로 남겼으면 1(두 방향이 모두면 2).';
COMMENT ON COLUMN taster_trust_places.tag_similarity IS
    '둘 다 기록했을 때 "어떤 곳이었나요?" 태그와 매장 이용 조건이 겹친 정도(겹친 수 ÷ 합친 수, 0~1). 둘 다 아무것도 고르지 않았거나 '
    '한쪽만 기록했으면 비어 있다. 신뢰의 같은 맛집 태그 일치는 이 값의 평균이다.';
COMMENT ON COLUMN taster_trust_places.upd_dt IS '이 줄을 마지막으로 다시 계산한 시각.';

-- 이미 있는 기록·별로였어요로 처음 값을 채웁니다. TasteTrustService.CONTRIBUTIONS와 같은 계산을 모든 맛집에 한 번에 합니다.
WITH reactions AS (
    SELECT place_id, account_id, record_id, false AS disliked FROM restaurant_records
    UNION ALL
    SELECT place_id, account_id, NULL, true FROM user_place_dislikes
),
people AS (
    SELECT place_id, account_id,
           (array_agg(record_id) FILTER (WHERE record_id IS NOT NULL))[1] AS record_id,
           bool_or(disliked) AS disliked
    FROM reactions
    GROUP BY place_id, account_id
),
labels AS (
    SELECT record_id, tag_name AS name FROM restaurant_record_tags
    UNION
    SELECT record_id, condition_name FROM restaurant_record_visit_conditions
),
pairs AS (
    SELECT a.place_id, a.account_id, b.account_id AS other_account_id,
           a.record_id IS NOT NULL AND b.record_id IS NOT NULL AS agreed,
           (a.record_id IS NOT NULL AND b.disliked)::int + (a.disliked AND b.record_id IS NOT NULL)::int AS conflict_count,
           a.record_id, b.record_id AS other_record_id
    FROM people a
    JOIN people b ON b.place_id = a.place_id AND b.account_id <> a.account_id
)
INSERT INTO taster_trust_places (account_id, place_id, other_account_id, agreed, conflict_count, tag_similarity)
SELECT p.account_id, p.place_id, p.other_account_id, p.agreed, p.conflict_count,
       CASE WHEN p.agreed THEN (
           SELECT CASE WHEN count(*) > 0
                       THEN round(count(*) FILTER (WHERE named.mine AND named.theirs)::numeric / count(*), 12) END
           FROM (
               SELECT l.name, bool_or(l.record_id = p.record_id) AS mine, bool_or(l.record_id = p.other_record_id) AS theirs
               FROM labels l
               WHERE l.record_id IN (p.record_id, p.other_record_id)
               GROUP BY l.name
           ) named
       ) END
FROM pairs p
WHERE p.agreed OR p.conflict_count > 0;
