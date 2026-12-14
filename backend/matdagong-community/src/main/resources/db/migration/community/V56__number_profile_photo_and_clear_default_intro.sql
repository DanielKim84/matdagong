-- 2026-12-11 (보드 15 결정)
-- 1) 프로필 사진도 배경 사진처럼 사진마다 번호를 둡니다. 사진 주소가 /media/profiles/<계정>/avatar/<사진 번호>가 되어
--    사진을 바꾸면 주소가 바뀌므로, 오래 캐시해도 옛 사진이 남지 않습니다(전에는 프로필 수정 시각을 ?v=로 붙여 소개만
--    고쳐도 사진을 다시 받았음). 서버 ProfileImageService가 사진을 저장할 때 새 번호를 넣고, 지우면 비웁니다.
ALTER TABLE user_profiles ADD COLUMN profile_img_id UUID;

UPDATE user_profiles SET profile_img_id = gen_random_uuid() WHERE profile_img_data IS NOT NULL;

ALTER TABLE user_profiles
    ADD CONSTRAINT ck_user_profiles_img_id CHECK ((profile_img_data IS NULL) = (profile_img_id IS NULL));

COMMENT ON COLUMN user_profiles.profile_img_id IS
    '프로필 사진 번호. 사진을 바꿀 때마다 새로 정하고 사진 주소(/media/profiles/<계정>/avatar/<번호>)에 쓴다. 사진이 없으면 NULL.';

-- 2) 새 프로필은 소개를 비워 둡니다. 소개가 없으면 화면이 기본 문구("맛있는 장소를 찾아 기록하고 있어요.")를 보여 주고,
--    프로필 편집 소개 칸에는 그 문구를 흐린 예시로만 둡니다. 전에 기본 문구를 그대로 저장한 프로필도 비웁니다.
UPDATE user_profiles SET intro = NULL WHERE intro = '맛있는 장소를 찾아 기록하고 있어요.';

COMMENT ON COLUMN user_profiles.intro IS
    '공개 프로필 소개(300자까지). 쓰지 않으면 NULL이고, 화면이 기본 문구를 대신 보여 준다.';
