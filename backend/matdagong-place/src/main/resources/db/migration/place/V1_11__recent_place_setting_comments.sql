-- 최근 본 곳을 남기는 기간·수를 관리자 "운영 설정"으로 옮겼습니다(2026-12-29 사용자 결정, 값은 커뮤니티 DB operation_settings).
-- 숫자로 적어 둔 설명을 설정 이름으로 고칩니다. 표·색인은 바뀌지 않습니다.
COMMENT ON TABLE user_recent_places IS
    '사용자별 최근 본 맛집. 상세 화면을 연 시각 기준으로 운영 설정 RECENT_PLACE_KEEP_DAYS(처음 15일) 동안, RECENT_PLACE_MAX(처음 30곳)까지 남긴다.';
COMMENT ON COLUMN user_recent_places.viewed_at IS
    '마지막으로 맛집 상세를 연 시각. 운영 설정 RECENT_PLACE_KEEP_DAYS가 지나면 목록에서 빠지고, 그 사람이 다음에 볼 때 지운다.';
