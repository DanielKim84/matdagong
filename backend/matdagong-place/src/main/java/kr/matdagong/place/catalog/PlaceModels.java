package kr.matdagong.place.catalog;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Arrays;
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
     * @param providerCode 지도 제공자(KAKAO 등)입니다.
     * @param closed 관리자가 폐업으로 표시한 가게면 true입니다. 발견 지도·검색에는 나오지 않고, 상세·내 기록에서 "폐업한 가게예요"로
     *     보여 줍니다(restaurant_places.closed_at).
     */
    public record PlaceView(
            String id,
            String name,
            String category,
            String address,
            double latitude,
            double longitude,
            int recordCount,
            List<TasterRecordView> tasters,
            String providerCode,
            String providerPlaceId,
            String providerPhone,
            String providerUrl,
            String roadAddress,
            String lotAddress,
            boolean closed) {}

    /**
     * 맛객 한 명이 이 장소에 남긴 기록입니다. 작성자 사진·캐릭터는 담지 않고 화면이 커뮤니티 프로필에서 채웁니다.
     *
     * @param photos 기록 사진 주소(PlaceMediaUrls)입니다. 공개·나만 보기 기록 모두 같은 고정 주소입니다.
     * @param recordedAt 기록을 남긴 시각(ISO-8601)입니다. 피드 최신순, 기록 일기 달력, 모음과 맛객 프로필의 기록 정렬에 씁니다.
     * @param editedAt 기록 내용을 마지막으로 고친 시각(ISO-8601)입니다. 고친 적 없으면 null이고, 피드 카드 "수정됨"에 씁니다.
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
            String recordedAt,
            String editedAt) {}

    /**
     * 기록 속 대표 메뉴 한 줄입니다.
     *
     * @param photo 메뉴 사진 주소(PlaceMediaUrls)입니다.
     * @param checkedAt 맛객이 이름·가격을 적은 시각(UTC ISO-8601, restaurant_record_menus.checked_dt)입니다. 맛집 상세
     *     대표 메뉴의 "N개월 전 기록"에 씁니다. 공개 설정만 바꾸면 그대로라 기록 수정일과 다릅니다.
     */
    public record MenuView(String name, int price, String photo, String checkedAt) {}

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

    /**
     * 발견 지도에 지금 보이는 범위(위도 south~north, 경도 west~east)입니다. 화면이 지도를 움직일 때마다 보냅니다.
     * 네 값 중 하나라도 없으면 범위 없이(null) 봅니다.
     */
    public record MapArea(double south, double west, double north, double east) {
        public static MapArea of(Double south, Double west, Double north, Double east) {
            if (south == null || west == null || north == null || east == null) return null;
            return new MapArea(
                    Math.min(south, north), Math.min(west, east), Math.max(south, north), Math.max(west, east));
        }
    }

    /**
     * 피드 요청입니다(PlaceBrowseService.feed). tasterIds가 null이면 모든 맛객(전체 탭), 있으면 그 맛객들(구독 탭)만입니다.
     * before는 앞 묶음 응답의 nextBefore입니다. 스토리는 StoryRequest로 따로 받습니다.
     */
    public record FeedRequest(@Size(max = 1000) List<String> tasterIds, String before, @Min(1) @Max(200) int limit) {}

    /** 구독한 맛객 스토리 요청입니다(PlaceBrowseService.stories). since는 새 기록으로 치는 기간의 시작(ISO-8601)입니다. */
    public record StoryRequest(@NotNull @Size(max = 1000) List<String> tasterIds, @NotBlank String since) {}

    /** 피드 카드 하나: 장소(공개 기록 전부)와 카드에 쓸 기록의 맛객 ID입니다. */
    public record FeedItem(PlaceView place, String tasterId) {}

    /** 피드 한 묶음입니다. nextBefore가 null이면 더 받을 기록이 없습니다. */
    public record FeedPage(List<FeedItem> items, String nextBefore) {}

    /** 맛객 탭 숫자 요청입니다. 위치·지역을 모르면 비워 보내고, 그 숫자(nearbyCount·areaCount)는 0입니다. */
    public record TasterStatsRequest(Double latitude, Double longitude, @Size(max = 10) List<@Valid AreaMatch> areas) {
        public List<AreaMatch> areasOrEmpty() {
            return areas == null ? List.of() : areas;
        }
    }

    /**
     * 활동 지역 하나를 주소와 견줄 모양입니다. 화면이 models/region regionContains와 같은 기준으로 만들어 보냅니다.
     *
     * @param sidoNames 시·도의 짧은 이름과 공식 이름("서울", "서울특별시"). 주소 첫 낱말이 이 중 하나여야 합니다.
     * @param parts 시·도 아래 이름("마포구", "연남동"). 주소 낱말에 모두 있어야 합니다.
     */
    public record AreaMatch(@NotEmpty @Size(max = 4) List<String> sidoNames, @Size(max = 4) List<String> parts) {
        public boolean contains(String address) {
            if (address == null || address.isBlank()) return false;
            List<String> words = Arrays.asList(address.trim().split("\\s+"));
            return sidoNames.contains(words.getFirst()) && (parts == null || words.containsAll(parts));
        }
    }

    /**
     * 맛객 한 명의 공개 기록 숫자입니다. recordCount는 "기록 N곳"과 기록 많은 순, cafeCount는 분야(카페·디저트·식당),
     * nearbyCount·areaCount는 내 주변·내 지역 거르기와 그 안 기록 수입니다.
     */
    public record TasterRecordStats(String tasterId, int recordCount, int cafeCount, int nearbyCount, int areaCount) {}
}
