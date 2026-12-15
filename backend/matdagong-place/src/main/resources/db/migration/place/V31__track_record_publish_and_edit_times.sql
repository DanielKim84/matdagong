-- 구독자 "새 기록" 알림 기준(처음 공개된 시각)과 피드 "수정됨" 표시(내용을 고친 시각)를 기록에 남깁니다.
ALTER TABLE restaurant_records
    ADD COLUMN first_published_at TIMESTAMPTZ,
    ADD COLUMN edited_at TIMESTAMPTZ;

-- 이미 공개된 기록은 그동안 구독자 알림을 보냈으므로 남긴 시각으로 채웁니다(다음에 고치거나 공개 범위를 바꿔도 다시 알리지 않게).
UPDATE restaurant_records SET first_published_at = reg_dt WHERE visibility = 'PUBLIC';

COMMENT ON COLUMN restaurant_records.first_published_at IS
    '처음 공개된 시각. 이때 한 번만 구독자에게 새 기록 알림을 보내고, 나만 보기로 바꿨다 다시 공개해도 비우지 않음(PlaceRecordService)';
COMMENT ON COLUMN restaurant_records.edited_at IS
    '기록 내용(글·메뉴·태그·사진)을 마지막으로 고친 시각. 피드 카드 "수정됨"에 씀. 공개 범위만 바꾼 것은 넣지 않음';
