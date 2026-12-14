-- 2026-12-11 맛객이 스스로 고르던 분야(식당·카페·둘 다)를 없앱니다(사용자 결정).
-- 믿음 기반 서비스라 "카페 맛객"은 스스로 정한 값보다 실제 기록이 정확하고, 분야가 있으면 다른 가게를 기록하기 망설이게 되며
-- 바꾸지 않아 낡은 값이 남기 때문입니다. 취향 태그는 매장 이용(VISIT)을 뺀 모든 분류에서 고르고(ProfileModels.PROFILE_TAG_GROUPS),
-- 취향 %(TasteMatch)는 태그만으로 계산하며, 맛객 탭의 분야 표시·거르기는 화면이 공개 기록의 가게 분류로 정합니다.
-- 칼럼 말고는 데이터를 바꾸지 않습니다(이미 고른 취향 태그는 그대로 두고, CHECK ck_user_profiles_taster_focus는 칼럼과 함께 지워짐).

ALTER TABLE user_profiles DROP COLUMN taster_focus;

COMMENT ON TABLE user_profile_tags IS
    '맛객의 취향 태그(매장 이용 VISIT을 뺀 분류, 분류별 한도 안). 맛객 프로필에 공개되고 내 맛객 취향 %(TasteMatch) 계산에도 쓴다.';
