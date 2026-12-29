package kr.matdagong.place.catalog;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;

/** 장소 모듈이 화면에 제공하는 장소 정보와 맛객별 방문 기록의 응답 자료형입니다. */
public final class PlaceModels {
    private PlaceModels() {}

    /** 기록 공개 범위입니다. DB의 restaurant_records.visibility 값과 같습니다. */
    public enum RecordVisibility {
        PUBLIC,
        PRIVATE
    }

    /**
     * 맛집 상세의 장소 하나와 그 장소의 맛객별 기록(최신순)입니다(PlaceViewLoader.loadDetail). 목록은 그리는 것만 담은
     * {@link PlaceSummaryView}를 씁니다.
     *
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
     * @param partial 맛집 상세에서 맛객이 많아 대표 메뉴·취향 태그를 빼고 보낸 기록이면 true입니다(PlaceViewLoader.DETAIL_FULL_RECORDS).
     *     화면은 그 맛객을 고를 때 GET /places/{id}/records/{tasterId}로 전체 기록을 받습니다.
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
            String editedAt,
            boolean partial) {}

    /**
     * 기록 속 대표 메뉴 한 줄입니다.
     *
     * @param photo 메뉴 사진 주소(PlaceMediaUrls)입니다.
     * @param checkedAt 맛객이 이름·가격을 적은 시각(UTC ISO-8601, restaurant_record_menus.checked_dt)입니다. 맛집 상세
     *     대표 메뉴의 "N개월 전 기록"에 씁니다. 공개 설정만 바꾸면 그대로라 기록 수정일과 다릅니다.
     */
    public record MenuView(String name, int price, String photo, String checkedAt) {}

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
     * 목록 카드에 그리는 기록 하나입니다(맛집 상세의 TasterRecordView에서 카드가 쓰는 것만). 작성자 사진·점수는 담지 않고 화면이 보이는
     * 맛객만 맛객 정보(GET /tasters?ids=)로 채웁니다.
     *
     * @param note 추천 이유(한마디)
     * @param photo 그 기록의 첫 사진 주소. 없으면 null
     * @param recordedAt 기록을 남긴 시각(ISO-8601)
     * @param editedAt 기록 내용을 마지막으로 고친 시각(ISO-8601). 고친 적 없으면 null(피드 카드 "수정됨")
     */
    public record RecordSummaryView(
            String tasterId,
            String tasterName,
            String note,
            String photo,
            RecordVisibility visibility,
            String recordedAt,
            String editedAt) {}

    /**
     * 목록 한 줄의 장소입니다(발견·피드·스토리·맛객 추천 맛집·내 지도·최근 본 곳·내 기록, 2026-12-22 점검 4번). 그동안은 장소마다 모든
     * 기록(메뉴·태그·사진 포함)을 담아 보냈고, 이제 카드가 그리는 것만 담습니다(PlaceSummaryLoader). 상세는 {@link PlaceView}입니다.
     *
     * @param recordCount 보는 사람을 뺀 다른 맛객의 보이는 공개 기록 수입니다(카드 "맛객 민지 외 N명"). 발견은 고른 맛객 관계(구독·구독
     *     안 한) 안의 수입니다. 계정마다 장소 하나에 기록은 하나라 맛객 수와 같습니다.
     * @param photo 카드 대표 사진: 대표 기록 사진 → 내 기록 사진 → 그 장소의 다른 보이는 기록 사진(최신, 내 기록은 맨 뒤). 없으면 null
     * @param lead 카드의 대표 맛객 기록(한마디·점수 칩). 발견·내 지도·최근 본 곳은 서버 추천 순서(믿고 가는 맛객 → 구독 → 취향 % → 최신,
     *     TasterAffinity.leadOrder) 첫 기록, 피드·스토리·맛객 추천 맛집은 그 카드의 기록입니다. 다른 맛객 기록이 없으면 null
     * @param mine 내 기록(최근 본 곳·내 기록 목록만 담음). 없으면 null
     * @param subscribedCount 보는 사람이 구독한 맛객 가운데 이 장소에 보이는 공개 기록을 남긴 맛객 수입니다(카드 사진 위 "구독 N명").
     *     대표 맛객(lead)이 누구인지와 상관없이 셉니다(대표는 믿고 가는 맛객이 먼저라 구독한 맛객이 아닐 수 있음).
     * @param subscribedTasterId 그 가운데 가장 나중에 기록한 맛객(알약의 얼굴). 없으면 null
     */
    public record PlaceSummaryView(
            String id,
            String name,
            String category,
            String address,
            double latitude,
            double longitude,
            int recordCount,
            String photo,
            RecordSummaryView lead,
            RecordSummaryView mine,
            int subscribedCount,
            String subscribedTasterId,
            String providerCode,
            String providerPlaceId,
            String providerPhone,
            String providerUrl,
            String roadAddress,
            String lotAddress,
            boolean closed) {}

    /** 발견의 구독 여부 칩(전체·구독 중·구독 안 함)입니다. */
    public enum DiscoverScope {
        ALL,
        SUBSCRIBED,
        UNSUBSCRIBED
    }

    /**
     * 발견의 분야 칩(전체·식당·카페·디저트)입니다. 가게 분류에 카페 낱말(AppRules.PLACE_CAFE_CATEGORY_WORDS)이 있으면 카페·디저트,
     * 없으면 식당입니다(맛객 분야 TasterRecordCounts, 화면 models/place isCafeCategory와 같은 기준).
     */
    public enum DiscoverFocus {
        ALL,
        RESTAURANT,
        CAFE_DESSERT
    }

    /** 발견 목록 정렬: 추천순, 가까운 순(내 위치를 모르면 추천순)입니다. */
    public enum DiscoverSort {
        RECOMMENDED,
        DISTANCE
    }

    /**
     * 발견 지도 목록·검색 결과(POST /places/discover)와 지도 핀(POST /places/discover/pins) 요청입니다. 거르기는 둘이 같습니다.
     *
     * @param query 검색어. 있어도 목록·핀 모두 지도 범위 안에서만 찾습니다(전국에서 찾지 않음, 2026-12-22 사용자 지시).
     * @param south 지도 범위(목록은 마커가 2/3 이상 보이는 범위, 핀은 지도 전체 범위). 목록·핀 모두 늘 필요하고, 없으면 빈 묶음입니다
     *     (목록에서 placeId로 한 곳만 받을 때는 없어도 됨).
     * @param focus 분야(없으면 전체). 식당이면 카페·디저트 가게를, 카페·디저트면 그 밖의 가게를 뺍니다.
     * @param cuisines 음식 종류·카페 종류 태그(없으면 전체). 여러 개면 고른 관계의 기록이 그중 하나라도 가지면 맞습니다("한식이나 일식",
     *     2026-12-23 사용자 결정. 그전엔 하나만 고름)
     * @param tags 탐색 태그(여행·나들이·뷰·분위기·누구와·언제). 고른 관계의 기록이 모두 가져야 맞습니다.
     * @param conditions 매장 이용 정보. 고른 관계의 기록이 모두 가져야 맞습니다.
     * @param latitude 내 위치(가까운 순, 추천순의 같은 단계 안 거리). 모르면 null
     * @param cursor 앞 묶음 응답의 nextCursor(목록만)
     * @param placeId 지도에서 고른 핀 하나의 카드만 받을 때(목록만, 같은 거르기·대표 맛객)
     * @param zoomLevel 지도 배율(카카오 level, 핀만). 클수록 넓게 봅니다.
     */
    public record DiscoverRequest(
            @Size(max = 100) String query,
            Double south,
            Double west,
            Double north,
            Double east,
            DiscoverScope scope,
            DiscoverFocus focus,
            @Size(max = 30) List<@Size(max = 30) String> cuisines,
            @Size(max = 30) List<@Size(max = 30) String> tags,
            @Size(max = 30) List<@Size(max = 30) String> conditions,
            DiscoverSort sort,
            Double latitude,
            Double longitude,
            @Size(max = 200) String cursor,
            @Size(max = 40) String placeId,
            @Min(1) @Max(14) Integer zoomLevel) {
        public MapArea area() {
            return MapArea.of(south, west, north, east);
        }

        public DiscoverScope scopeOrDefault() {
            return scope == null ? DiscoverScope.ALL : scope;
        }

        public DiscoverFocus focusOrDefault() {
            return focus == null ? DiscoverFocus.ALL : focus;
        }

        public boolean hasPosition() {
            return latitude != null && longitude != null;
        }

        /** 정렬입니다. 가까운 순인데 내 위치를 모르면 추천순입니다(화면 칩도 추천순으로 보임). */
        public DiscoverSort sortOrDefault() {
            return sort == DiscoverSort.DISTANCE && hasPosition() ? DiscoverSort.DISTANCE : DiscoverSort.RECOMMENDED;
        }

        /** 고른 관계의 기록이 그중 하나라도 가져야 하는 음식 종류·카페 종류 태그 이름입니다. */
        public String[] cuisineNames() {
            return namesOf(cuisines);
        }

        /** 고른 관계의 기록이 모두 가져야 하는 탐색 태그 이름입니다. */
        public String[] tagNames() {
            return namesOf(tags);
        }

        public String[] conditionNames() {
            return namesOf(conditions);
        }

        private static String[] namesOf(List<String> names) {
            if (names == null) return new String[0];
            return names.stream()
                    .map(String::trim)
                    .filter(name -> !name.isEmpty())
                    .distinct()
                    .toArray(String[]::new);
        }
    }

    /**
     * 발견 목록 한 묶음입니다(20곳).
     *
     * @param totalCount 조건에 맞는 전체 장소 수("검색 결과 N곳"·"지도에 보이는 곳 N곳")
     */
    public record DiscoverPage(List<PlaceSummaryView> items, String nextCursor, int totalCount) {}

    /** 조건에 맞는 곳의 수만입니다(발견 필터 화면의 "N곳 보기", DiscoverPage.totalCount와 같은 수). */
    public record DiscoverCount(int totalCount) {}

    /** 지도 핀 종류: 구독한 맛객의 기록이 있는 곳, 그 밖의 맛객 기록만 있는 곳입니다. */
    public enum PinKind {
        SUBSCRIBED,
        OTHER
    }

    /**
     * 지도 핀 하나입니다. 핀 가운데 얼굴(tasterId·tasterName·avatar·avatarVariant)은 구독 핀이면 구독한 맛객 중 믿고 가는 맛객 → 최신, 그
     * 밖이면 믿고 가는 맛객 → 최신 기록의 맛객입니다(TasterAffinity.faceOrder).
     *
     * @param name 가게 이름(핀의 화면 읽기용 이름)
     * @param trusted 믿고 가는 맛객의 기록이 있는 곳(별 표식)
     * @param avatar 맛객 사진 주소. 없으면 null(화면이 기본 캐릭터를 그림)
     */
    public record DiscoverPin(
            String id,
            String name,
            double latitude,
            double longitude,
            PinKind kind,
            boolean trusted,
            String tasterId,
            String tasterName,
            String avatar,
            int avatarVariant) {}

    /** 묶음 마커 하나: 묶인 장소들의 평균 위치와 수입니다. */
    public record DiscoverCluster(double latitude, double longitude, int count) {}

    /** 맛객 프로필 "맛집 지도"의 핀 하나입니다(그 맛객이 공개로 기록한 장소, 내 프로필이면 나만 보기 기록 장소도 포함). */
    public record TasterPin(String id, String name, double latitude, double longitude) {}

    /**
     * 맛객 프로필 "맛집 지도"에 그릴 핀과 묶음입니다(PlaceBrowseService.tasterPins). 그 맛객의 공개 기록 장소(내 프로필이면
     * 나만 보기 기록 장소도 포함)가 모두 핀이나 묶음에 듭니다.
     *
     * @param totalCount 지도에 올릴 수 있는 장소 수(추천 맛집 목록 byTaster와 같은 조건, 내 프로필이면 나만 보기 기록 장소를 더한 수)
     * @param bounds 그 장소를 모두 감싸는 범위(지도를 처음 맞추고 "전체" 칩으로 다시 맞춤). 장소가 없으면 null
     */
    public record TasterPins(List<TasterPin> pins, List<DiscoverCluster> clusters, int totalCount, MapArea bounds) {}

    /** 지도에 그릴 핀과 묶음 마커입니다. 조건에 맞는 모든 장소가 핀이나 묶음 중 하나에 들어갑니다(PlaceDiscoverService.pins). */
    public record DiscoverPins(List<DiscoverPin> pins, List<DiscoverCluster> clusters) {}

    /**
     * 피드 갈래입니다(GET /places/feed?scope=, PlaceBrowseService.feed). SUBSCRIBED는 보는 사람이 지금 이용 중인 구독의 맛객 기록만(서버가
     * TasterDirectory.subscriptions로 구함, 화면 피드 "구독" 칩), ALL은 모든 맛객 기록(화면 "전체" 칩)입니다.
     */
    public enum FeedScope {
        SUBSCRIBED,
        ALL
    }

    /**
     * 스토리 줄의 맛객 한 명입니다(PlaceBrowseService.stories). records는 스토리 뷰어가 넘겨 볼 기록으로, 안 본 새 기록이 있으면 그것만
     * 오래된 것부터(최대 story.limit개), 없으면 가장 최근 기록 story.latestPerTaster개를 최신부터 담습니다(카드 모양, lead가 그 기록).
     * 기록이 하나도 없는 구독 맛객은 records가 비어 있고 화면은 링을 누르면 프로필로 보냅니다.
     *
     * @param unseenCount 아직 보지 않은 최근 story.windowDays일 기록 수(링을 코랄로 켜고 "안 본 새 기록 N개"로 읽어 줌)
     */
    public record StoryGroupView(String tasterId, int unseenCount, List<PlaceSummaryView> records) {}

    /** 스토리에서 본 기록입니다(POST /places/stories/seen). 기록은 가게와 맛객으로 정해집니다(한 맛객은 가게마다 기록 하나). */
    public record StorySeenRequest(@NotBlank String placeId, @NotBlank String tasterId) {}
}
