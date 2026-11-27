-- 2026-11-26 매장 이용(VISIT) 태그마다 역할을 둡니다. 매장 이용에는 찾아가는 이유(주차 편리·포장 가능 등)와 피하는 이유
-- (주차 어려움·불친절 경험 등)가 섞여 있어, 화면이 이름을 보고 나누지 않고 사전이 정합니다. 새 매장 이용 태그를 넣을 때도 역할을 함께 정합니다.
-- - SEEK: 찾아가는 이유. 발견 필터의 매장 이용 칩에만 보입니다.
-- - AVOID: 피하는 이유. 프로필 편집의 피하고 싶은 매장 이용 조건에만 보입니다.
-- - BOTH: 사람마다 다름(예약 권장·반려동물 동반). 두 곳 모두에 보입니다.
-- 기록하기의 매장 이용은 역할과 관계없이 모두 고릅니다(다녀와서 본 사실을 남기는 곳).

ALTER TABLE taste_tags ADD COLUMN visit_role VARCHAR(8);

UPDATE taste_tags
SET visit_role = CASE
    WHEN tag_name IN ('주차 어려움', '웨이팅 있는 곳', '브레이크타임 있음', '노키즈존', '불친절 경험') THEN 'AVOID'
    WHEN tag_name IN ('예약 권장', '반려동물 동반') THEN 'BOTH'
    ELSE 'SEEK'
END
WHERE tag_group = 'VISIT';

-- 매장 이용 태그에만 역할이 있고, 매장 이용 태그는 반드시 역할이 있습니다.
ALTER TABLE taste_tags
    ADD CONSTRAINT ck_taste_tags_visit_role
        CHECK ((tag_group = 'VISIT') = (visit_role IS NOT NULL) AND (visit_role IS NULL OR visit_role IN ('SEEK', 'AVOID', 'BOTH')));

-- 찾아가는 이유인 태그를 피하고 싶은 조건으로 고른 것은 지웁니다(V50 뒤 잠시 모든 매장 이용 태그를 고를 수 있었음).
DELETE FROM user_excluded_tags
WHERE tag_id IN (SELECT tag_id FROM taste_tags WHERE visit_role = 'SEEK');

COMMENT ON COLUMN taste_tags.visit_role IS
    '매장 이용(VISIT) 태그의 역할: SEEK(찾아가는 이유, 발견 필터), AVOID(피하는 이유, 피하고 싶은 매장 이용 조건), '
    'BOTH(사람마다 다름, 두 곳 모두). 다른 분류는 NULL. 기록하기의 매장 이용은 역할과 관계없이 모두 고른다.';
COMMENT ON TABLE user_excluded_tags IS
    '나만 보는 피하고 싶은 매장 이용 조건(VISIT 태그 중 visit_role이 AVOID·BOTH인 것). 이 조건이 있는 맛집은 내 목록·지도에서 뺀다. '
    '다른 사용자에게 보이지 않는다.';
