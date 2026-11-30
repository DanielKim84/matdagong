-- 2026-11-30: 기록하기 4단계에서 한 줄 추천(60자)과 자세한 이야기(500자)의 한도를 따로 셉니다. 예전에는 두 글을 합쳐 500자라
-- 한 줄 추천을 쓰면 자세한 이야기 한도가 줄어(예: 0 / 476) 헷갈렸습니다. 저장은 지금처럼 "한 줄 추천 + 줄바꿈 + 자세한 이야기"
-- 한 칸이라 60 + 1 + 500 = 561자로 넓힙니다(화면 recordModel REASON_MAX, 서버 CreatePlaceRecordRequest.reason과 같게).

ALTER TABLE restaurant_records ALTER COLUMN reason TYPE VARCHAR(561);

COMMENT ON COLUMN restaurant_records.reason IS
    '추천 이유(5~561자). 첫 줄이 한 줄 추천(60자까지), 나머지가 자세한 이야기(500자까지)이고 줄바꿈 하나로 잇는다.';
