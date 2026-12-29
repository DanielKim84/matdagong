package kr.matdagong.place.mine;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import kr.matdagong.common.time.DayCount;
import kr.matdagong.place.catalog.PlaceModels.DiscoverCluster;
import kr.matdagong.place.catalog.PlaceModels.MapArea;
import kr.matdagong.place.catalog.PlaceModels.PlaceSummaryView;
import kr.matdagong.place.draft.QuickDraftModels.QuickPlaceDraftView;

/** 내 장소(가볼 곳·다녀온 곳·내 기록·별로였던 곳·최근 본 곳) API의 요청·응답 자료형입니다(MyPlaceController). */
public final class MyPlaceModels {
    private MyPlaceModels() {}

    /**
     * 화면에서 부르는 내 장소의 세 갈래입니다(화면 screens/mymap/myMapModel MyPlaceCategory와 같음). 한 장소는 내 기록 → 다녀온 곳 → 가볼
     * 곳 순서로 한 갈래에만 듭니다.
     * <ul>
     *   <li>RECORD: 내 기록이 있는 곳(공개·나만 보기)
     *   <li>VISITED: 다녀왔지만(user_place_visits) 아직 기록이 없고 별로였던 곳도 아닌 곳. 나 탭에서는 "기록할 곳"
     *   <li>WISH: 하트(가볼 곳)했고 다녀온 곳·내 기록이 아닌 곳
     * </ul>
     * 별로였던 곳은 어느 갈래에도 들지 않습니다(지도에서 빠지고 별로였던 곳 화면에만 있음).
     */
    public enum MyPlaceCategory {
        RECORD,
        VISITED,
        WISH
    }

    /**
     * 내 장소 목록 종류입니다. WISH·RECORD·TO_RECORD(다녀온 곳 갈래, 나 탭 "기록할 곳")는 위 세 갈래 하나씩이고, DRAFTS는 다녀온 곳
     * 가운데 빠른 저장이 있는 곳(기록하기 1단계 "빠른 저장한 곳 이어서 쓰기"), ALL은 세 갈래 모두(내 지도 "전체 장소 보기", 내 기록 →
     * 다녀온 곳 → 가볼 곳 순), DISLIKED는 별로였던 곳, RECENT는 최근 본 곳입니다.
     */
    public enum MyPlaceList {
        WISH,
        RECORD,
        TO_RECORD,
        DRAFTS,
        DISLIKED,
        RECENT,
        ALL
    }

    /** 내 지도 범위 칩: 전체 또는 세 갈래 하나입니다. */
    public enum MyMapScope {
        ALL,
        WISH,
        VISITED,
        RECORD
    }

    /**
     * 화면 표시(하트 · 다녀온 곳 · 별로였던 곳 · 내 기록이 있는 곳)에 쓰는 장소 ID 묶음입니다. 장소 내용은 담지 않습니다(목록은 화면마다
     * 나눠 받음, 2026-12-22 점검 7번).
     */
    public record MyMarks(List<String> liked, List<String> visited, List<String> disliked, List<String> recorded) {}

    /** 나 탭·내 지도의 갈래별 수입니다. 각 수는 같은 종류의 목록(MyPlacePage.allCount)과 같은 기준입니다. */
    public record MyPlaceCounts(int wish, int toRecord, int record, int disliked, int recent) {}

    /**
     * 내 장소 목록 한 줄입니다.
     *
     * @param at 목록을 줄 세우고 날짜 띠로 나누는 시각(ISO-8601): 가볼 곳은 하트한 때, 내 기록은 기록을 남긴 때, 다녀온 곳은 빠른 저장한
     *     때(없으면 다녀온 곳이 된 때), 별로였던 곳은 남긴 때, 최근 본 곳은 마지막으로 본 때
     * @param category 이 장소의 내 갈래(별로였던 곳 등 어느 갈래도 아니면 null)
     * @param place 목록 줄 장소. 내 기록이 있으면 mine에 담고, 내 기록 목록 말고는 다른 맛객의 대표 기록(lead)도 담습니다
     * @param draft 다녀온 곳 목록에서 빠른 저장한 곳이면 그 빠른 저장(기록하기로 이어 쓸 가게 정보). 다른 목록·빠른 저장 없는 곳은 null
     */
    public record MyPlaceView(String at, MyPlaceCategory category, PlaceSummaryView place, QuickPlaceDraftView draft) {}

    /**
     * 내 장소 목록 한 묶음(20곳)입니다. 아래 수는 받은 묶음이 아니라 조건 전체 기준입니다.
     *
     * @param nextCursor 다음 묶음 요청의 cursor. 더 없으면 null
     * @param totalCount 고른 조건(분류 칩·공개 범위 칩·기간)에 맞는 수("조건에 맞는 곳 N곳", 기록 달력 "N곳")
     * @param allCount 조건 없이 그 목록 전체 수(제목 "가볼 곳 N곳", 내 기록 칩 "전체 (N)")
     * @param dayCounts 고른 조건에 맞는 줄의 날마다 수(요청한 시간대, 오늘부터 shared/app-rules.json list.dayBandPastDays일 전까지만,
     *     최근 날부터). 화면 날짜 띠·기간 띠의 "N곳"이 이 수를 더하고, 그보다 오래된 띠("그 전")는 totalCount에서 뺀 수입니다
     * @param cuisines 가볼 곳의 분류 칩(가게 분류 첫 단계, 그 분류에서 가장 최근에 하트한 순). 다른 목록은 빈 목록
     * @param publicCount 내 기록의 공개 수(칩 "공개 (N)"). 다른 목록은 0
     * @param privateCount 내 기록의 나만 보기 수(칩 "나만 보기 (N)"). 다른 목록은 0
     */
    public record MyPlacePage(
            List<MyPlaceView> items,
            String nextCursor,
            int totalCount,
            int allCount,
            List<DayCount> dayCounts,
            List<String> cuisines,
            int publicCount,
            int privateCount) {}

    /**
     * 기록 달력의 하루입니다(GET /mine/record-days).
     *
     * @param count 그날 남긴 내 기록 수
     * @param photo 달력 칸에 넣을 그날 대표 사진(그날 가장 나중에 남긴 기록의 첫 사진 주소). 그날 기록에 사진이 없으면 null
     */
    public record RecordDay(LocalDate day, int count, String photo) {}

    /**
     * 내 지도 핀 요청입니다. south~east는 지도 전체 범위(핀·묶음), visibleSouth~visibleEast는 마커가 2/3 이상 보이는 범위("이 지역엔
     * 표시할 내 장소가 없어요"를 가릴 수)입니다.
     *
     * @param zoomLevel 지도 배율(카카오 level). 클수록 넓게 봅니다(MapPinGrid).
     */
    public record MyPinsRequest(
            MyMapScope scope,
            Double south,
            Double west,
            Double north,
            Double east,
            Double visibleSouth,
            Double visibleWest,
            Double visibleNorth,
            Double visibleEast,
            @Min(1) @Max(14) Integer zoomLevel) {
        public MapArea area() {
            return MapArea.of(south, west, north, east);
        }

        public MapArea visibleArea() {
            return MapArea.of(visibleSouth, visibleWest, visibleNorth, visibleEast);
        }

        public MyMapScope scopeOrDefault() {
            return scope == null ? MyMapScope.ALL : scope;
        }
    }

    /**
     * 내 지도 핀 하나입니다.
     *
     * @param privateRecord 내 기록이 나만 보기인 곳(핀에 자물쇠)
     */
    public record MyPin(
            String id,
            String name,
            double latitude,
            double longitude,
            MyPlaceCategory category,
            boolean privateRecord) {}

    /**
     * 내 지도에 그릴 핀과 묶음입니다.
     *
     * @param visibleCount 고른 갈래 가운데 마커가 2/3 이상 보이는 범위 안 장소 수(0이면 "이 지역엔 표시할 내 장소가 없어요")
     * @param bounds 고른 갈래 모든 장소를 감싸는 범위("내 장소 모두 보기"로 지도를 맞춤). 장소가 없으면 null
     */
    public record MyPins(List<MyPin> pins, List<DiscoverCluster> clusters, int visibleCount, MapArea bounds) {}

    /**
     * 카카오 같은 지도 제공자 가게 ID로 맛다공 장소와 내 갈래를 묻는 요청입니다(기록하기·빠른 저장의 가게 목록, 내 지도·발견의 카카오 가게
     * 검색 결과). 한 번에 카카오 검색 한두 쪽만큼만 받습니다.
     */
    public record ProviderLookupRequest(
            @Size(max = 20) String providerCode,
            @NotEmpty @Size(max = 30) List<@Size(max = 80) String> providerPlaceIds) {}

    /**
     * 맛다공에 있는 가게 하나입니다. 맛다공에 없는 가게는 응답에 없습니다.
     *
     * @param category 이 가게의 내 갈래(없으면 null)
     * @param place 목록 줄 장소(다른 맛객 대표 기록·기록 수·대표 사진, 내 기록이 있으면 mine)
     */
    public record ProviderMatch(String providerPlaceId, MyPlaceCategory category, PlaceSummaryView place) {}
}
