-- 2026-11-26 공개 스타일 태그(user_profile_tags, taster_focus)와 추천 취향(user_preference_tags LIKE, preference_focus)을
-- 하나의 "취향 태그"로 합칩니다. 내가 좋아해서 다니는 곳의 태그가 곧 추천받고 싶은 취향이라 둘을 따로 둘 까닭이 없고,
-- 같은 태그를 두 화면에서 따로 고르며 어긋나는 일이 잦았습니다. 취향 태그는 맛객 프로필에 보이고 맛객 취향 %에도 쓰입니다.
-- 피하고 싶은 조건(AVOID)만 나만 보는 설정으로 남기고, 표 이름을 user_excluded_tags로 바꿉니다(preference_type은 지움).
--
-- 합치는 규칙:
-- - 분야: 두 분야가 같으면 그대로, 다르면 둘 다(BOTH)로 둡니다.
-- - 태그: 공개 스타일 태그를 먼저, 추천 취향 태그를 뒤에 더하고 겹치면 하나만 둡니다. 분류 한도(서버 TasteTagGroup.maxSelections:
--   음식 종류·맛·카페 5개, 여행·뷰·"누구와 · 언제" 10개)를 넘으면 공개 스타일 태그 → 표시 순서 앞에서부터 한도만큼 남깁니다.

-- 1) 분야를 합칩니다.
UPDATE user_profiles
SET taster_focus = 'BOTH'
WHERE taster_focus <> preference_focus;

-- 2) 추천 취향(LIKE) 태그를 취향 태그에 더하고, 어느 쪽에서 왔는지 남겨 한도를 넘으면 공개 스타일 태그를 먼저 남깁니다.
CREATE TEMPORARY TABLE merged_taste_tags ON COMMIT DROP AS
SELECT account_id, tag_id, min(source_order) AS source_order
FROM (
    SELECT account_id, tag_id, 0 AS source_order FROM user_profile_tags
    UNION ALL
    SELECT account_id, tag_id, 1 AS source_order FROM user_preference_tags WHERE preference_type = 'LIKE'
) picked
GROUP BY account_id, tag_id;

DELETE FROM user_profile_tags;
INSERT INTO user_profile_tags (account_id, tag_id)
SELECT ranked.account_id, ranked.tag_id
FROM (
    SELECT merged.account_id, merged.tag_id, tag.tag_group,
           row_number() OVER (
               PARTITION BY merged.account_id, tag.tag_group ORDER BY merged.source_order, tag.sort_order
           ) AS rank_no
    FROM merged_taste_tags merged
    JOIN taste_tags tag ON tag.tag_id = merged.tag_id
) ranked
WHERE ranked.rank_no <= CASE WHEN ranked.tag_group IN ('TRAVEL', 'MOOD', 'OCCASION') THEN 10 ELSE 5 END;

-- 3) 피하고 싶은 조건만 남기고 표를 정리합니다.
DELETE FROM user_preference_tags WHERE preference_type <> 'AVOID';
ALTER TABLE user_preference_tags DROP COLUMN preference_type;
ALTER TABLE user_preference_tags RENAME TO user_excluded_tags;
ALTER INDEX idx_user_preference_tags_tag RENAME TO idx_user_excluded_tags_tag;
-- 표 이름을 바꾼 뒤 남은 기본 키·외래 키 이름도 맞춥니다(V16과 같은 방식).
DO $$
DECLARE
    item RECORD;
BEGIN
    FOR item IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'user_excluded_tags'::regclass AND conname LIKE 'user_preference_tags_%'
    LOOP
        EXECUTE format(
            'ALTER TABLE user_excluded_tags RENAME CONSTRAINT %I TO %I',
            item.conname,
            replace(item.conname, 'user_preference_tags_', 'user_excluded_tags_'));
    END LOOP;
END
$$;

ALTER TABLE user_profiles DROP COLUMN preference_focus;

COMMENT ON TABLE user_profile_tags IS
    '맛객의 취향 태그(분류별 한도 안). 맛객 프로필에 공개되고 내 맛객 취향 %(TasteMatch) 계산에도 쓴다. 분야는 user_profiles.taster_focus.';
COMMENT ON COLUMN user_profiles.taster_focus IS
    '취향 태그 분야: RESTAURANT(음식점), CAFE_DESSERT(카페·디저트), BOTH(둘 다). 고를 수 있는 태그 분류와 맛객 취향 %의 분야 일치에 쓴다.';
COMMENT ON TABLE user_excluded_tags IS
    '나만 보는 피하고 싶은 조건(매장 이용 VISIT 태그 중 화면이 정한 것). 이 조건이 있는 맛집은 내 목록·지도에서 뺀다. 다른 사용자에게 보이지 않는다.';
COMMENT ON COLUMN user_excluded_tags.account_id IS '사용자 계정 UUID.';
COMMENT ON COLUMN user_excluded_tags.tag_id IS '피하고 싶은 조건으로 고른 SMALLINT 태그 번호.';
