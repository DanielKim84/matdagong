-- 화면별로 나눠 받는 조회(PlaceBrowseService·PlaceQueryService.search)를 빠르게 합니다.
-- 피드: 공개 기록을 최신순(남긴 시각, 기록 ID)으로 한 묶음씩 읽습니다.
CREATE INDEX idx_restaurant_records_public_recent
    ON restaurant_records(reg_dt DESC, record_id DESC)
    WHERE visibility = 'PUBLIC';

-- 발견 지도: 지금 보이는 위·경도 범위 안의 장소만 읽습니다.
CREATE INDEX idx_restaurant_places_lat_lng
    ON restaurant_places(latitude, longitude);
