-- 태그 분류 순서를 코드(TasteTagGroup 선언 순서) 대신 DB에 둡니다(2026-12-17 점검 B2).
-- 태그 순서(taste_tags.sort_order)는 "분류 시작값(분류 순서 × 100) + 분류 안 순번"인데, 분류 시작값을 enum 선언 순서로 계산해
-- 코드에서 분류 순서만 바꿔도 이미 저장된 순서와 새로 더하는 태그의 순서가 어긋났습니다.

ALTER TABLE taste_tag_groups ADD COLUMN sort_order SMALLINT;

UPDATE taste_tag_groups SET sort_order = CASE tag_group
    WHEN 'CUISINE' THEN 1
    WHEN 'TASTE' THEN 2
    WHEN 'CAFE' THEN 3
    WHEN 'TRAVEL' THEN 4
    WHEN 'MOOD' THEN 5
    WHEN 'OCCASION' THEN 6
    WHEN 'VISIT' THEN 7
END;

ALTER TABLE taste_tag_groups ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE taste_tag_groups ADD CONSTRAINT uq_taste_tag_groups_sort_order UNIQUE (sort_order);
ALTER TABLE taste_tag_groups ADD CONSTRAINT ck_taste_tag_groups_sort_order CHECK (sort_order BETWEEN 1 AND 99);

COMMENT ON COLUMN taste_tag_groups.sort_order IS
    '분류 표시 순서(1부터). 태그 순서 taste_tags.sort_order의 분류 시작값이 이 값 × 100이다. 바꾸려면 그 분류 태그의 sort_order도 함께 다시 매긴다.';
COMMENT ON COLUMN taste_tags.sort_order IS
    '화면 표시 순서. 분류 시작값(taste_tag_groups.sort_order × 100) + 분류 안 순번(1~99). 관리자가 순서를 바꾸면 그 분류를 다시 매긴다.';
