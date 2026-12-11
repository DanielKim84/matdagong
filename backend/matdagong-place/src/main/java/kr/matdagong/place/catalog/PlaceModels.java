package kr.matdagong.place.catalog;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import org.springframework.jdbc.core.RowMapper;

/** 장소 모듈이 화면에 제공하는 장소 정보와 맛객별 방문 기록의 응답 자료형입니다. */
public final class PlaceModels {
    private PlaceModels() {}

    /** 기록 공개 범위입니다. DB의 restaurant_records.visibility 값과 같습니다. */
    public enum RecordVisibility {
        PUBLIC,
        PRIVATE
    }

    /**
     * 장소 하나와 그 장소의 맛객별 기록(최신순)입니다.
     *
     * @param recordCount 보이는 기록 수입니다. 내 기록함(OWN_ONLY)에서도 다른 맛객의 공개 기록까지 셉니다.
     * @param visitConditions 기록들의 매장 이용 조건을 합친 목록입니다.
     * @param providerCode 지도 제공자(KAKAO 등)입니다.
     */
    public record PlaceView(
            String id,
            String name,
            String category,
            String address,
            double latitude,
            double longitude,
            int recordCount,
            List<String> visitConditions,
            List<TasterRecordView> tasters,
            String providerCode,
            String providerPlaceId,
            String providerPhone,
            String providerUrl,
            String roadAddress,
            String lotAddress) {}

    /**
     * 맛객 한 명이 이 장소에 남긴 기록입니다. 작성자 사진·캐릭터는 담지 않고 화면이 커뮤니티 프로필에서 채웁니다.
     *
     * @param photos 기록 사진 주소(PlaceMediaUrls)입니다. 공개·나만 보기 기록 모두 같은 고정 주소입니다.
     * @param recordedAt 기록을 남긴 시각(ISO-8601)입니다. 피드 최신순, 기록 일기 달력, 모음과 맛객 프로필의 기록 정렬에 씁니다.
     */
    public record TasterRecordView(
            String tasterId,
            String tasterName,
            String note,
            List<MenuView> menus,
            List<String> tags,
            Map<String, String> tagGroups,
            List<String> visitConditions,
            List<String> photos,
            RecordVisibility visibility,
            String recordedAt) {}

    /**
     * 기록 속 대표 메뉴 한 줄입니다.
     *
     * @param photo 메뉴 사진 주소(PlaceMediaUrls)입니다.
     * @param checkedAt 맛객이 이름·가격을 적은 시각(UTC ISO-8601, restaurant_record_menus.checked_dt)입니다. 맛집 상세
     *     대표 메뉴의 "N개월 전 기록"에 씁니다. 공개 설정만 바꾸면 그대로라 기록 수정일과 다릅니다.
     */
    public record MenuView(String name, Integer price, String photo, String checkedAt) {}

    /**
     * 내가 표시한 장소(하트·별로였어요·다녀온 곳)와 표시한 시각(ISO-8601)입니다. 화면이 목록을 날짜 띠로 나눌 때 씁니다.
     *
     * @param markedAt 각 표시 테이블의 reg_dt입니다. 목록도 이 시각의 최신순입니다.
     */
    public record PlaceMarkView(String placeId, String markedAt) {
        /** place_id·reg_dt 칼럼을 읽습니다. 하트·별로였어요(PlaceLikeService)와 다녀온 곳(PlaceVisitService)이 함께 씁니다. */
        public static final RowMapper<PlaceMarkView> ROW_MAPPER = (rs, row) -> new PlaceMarkView(
                rs.getObject("place_id", UUID.class).toString(),
                JdbcTimes.instant(rs, "reg_dt").toString());
    }
}
