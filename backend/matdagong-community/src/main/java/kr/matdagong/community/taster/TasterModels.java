package kr.matdagong.community.taster;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;
import kr.matdagong.common.module.PlaceDirectory.AreaMatch;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.community.profile.ProfileModels.ActivityScope;

/** 맛객 목록 API의 요청·응답 자료형입니다. */
public final class TasterModels {
    private TasterModels() {}

    /**
     * 다른 맛객 한 명의 공개 프로필, 공개 기록 숫자, 나와의 취향·신뢰 비교 결과입니다. 맛객 탭 둘러보기(POST /tasters/browse)·화면에 보이는
     * 맛객만 묻기(GET /tasters?ids=)·한 명(GET /tasters/{id})·로그인 없는 공개 보기(GET /public/tasters?ids=)가 같은 모양입니다.
     *
     * @param recordCount 공개 기록 수("기록 N곳"). 보는 사람이 고른 피하고 싶은 조건으로 그 사람 목록에서 빠지는 장소의 기록은 뺀 수라,
     *     맛객 프로필 추천 맛집 목록과 같은 곳을 셉니다(2026-12-18 점검 12번).
     * @param kind 공개 기록의 가게 분류로 정한 분야. 공개 기록이 없으면 null입니다.
     * @param scopeRecordCount 맛객 탭 "내 주변"·"내 지역"을 골랐을 때 그 범위 안 공개 기록 수. 다른 범위·다른 API에서는 null입니다.
     * @param matchScore 나와의 취향 일치율(0~100). 계산 방법은 TasterQuery에 있고, 내가 고른 취향 태그가 없어 비교할 수 없으면 null입니다
     *     (겹치는 태그가 없는 0%와 구분). 화면은 0과 null 모두 취향 %를 숨깁니다(TasteScore).
     * @param trustScore 같은 맛집 경험으로 쌓인 신뢰 %(0~100). 함께 다녀온 맛집이 없으면 null이고 화면은 취향 %를 보여 줍니다.
     * @param trustLevel 신뢰 등급. trustScore가 null이면 null입니다.
     */
    public record TasterView(
            String tasterId,
            String tasterName,
            String avatar,
            int avatarVariant,
            List<String> profileCoverUrls,
            ActivityScope activityScope,
            List<String> activityRegions,
            String intro,
            int subscriberCount,
            List<String> profileTags,
            int recordCount,
            TasterKind kind,
            Integer scopeRecordCount,
            Integer matchScore,
            Integer trustScore,
            TrustLevel trustLevel) {}

    /**
     * 신뢰 %에 붙는 등급입니다. 등급을 잘게 나누지 않고 '믿고 가는 맛객' 하나만 둡니다. 기준 숫자는 관리자 "운영 설정"의 맛객 신뢰
     * 값입니다(처음 값: 함께 다녀온 맛집 5곳 미만이면 LEARNING, 80% 이상 TRUSTED, 10% 미만 DIFFERENT).
     */
    public enum TrustLevel {
        /** 아직 알아 가는 중(함께 다녀온 곳이 기준보다 적음) */
        LEARNING,
        /** 따로 표시하지 않음 */
        NORMAL,
        /** 믿고 가는 맛객 */
        TRUSTED,
        /** 입맛이 다른 편 */
        DIFFERENT
    }

    /**
     * 맛객의 분야입니다. 스스로 고르게 하지 않고 공개 기록의 가게 분류로 정합니다(2026-12-11 사용자 결정): 카페·디저트 가게가 운영
     * 설정 "카페·디저트 맛객" 비율(TASTER_CAFE_PERCENT, 처음 50%)을 넘으면 CAFE_DESSERT, 식당이 그 비율을 넘으면 RESTAURANT, 어느 쪽도 넘지
     * 않으면(처음 값에서는 정확히 반반) BOTH입니다(TasterQuery).
     */
    public enum TasterKind {
        RESTAURANT,
        CAFE_DESSERT,
        BOTH
    }

    /** 맛객 탭 정렬: 추천순(믿고 가는 맛객 → 신뢰 % → 취향 % → 입맛 다름) · 구독자 많은 순 · 기록 많은 순 */
    public enum TasterSort {
        TASTE,
        SUBSCRIBERS,
        RECORDS
    }

    /** 맛객 탭 분야 거르기. 둘 다(반반)인 맛객은 어느 분야에도 듭니다. */
    public enum TasterFocus {
        ALL,
        RESTAURANT,
        CAFE_DESSERT
    }

    /** 맛객 탭 지역 조건: 전체 · 내 주변(위치 가까이에 기록) · 내 지역(내 활동 지역) · 여행·드라이브 맛객 */
    public enum TasterScope {
        ALL,
        NEARBY,
        MY_AREA,
        TRAVEL
    }

    /** 맛객 탭 구독 여부 거르기 */
    public enum SubscriptionFilter {
        ALL,
        SUBSCRIBED,
        UNSUBSCRIBED
    }

    /**
     * 맛객 탭 둘러보기·검색 요청입니다(POST /api/v1/tasters/browse, 조회만 하지만 지역 목록을 본문으로 받음). query가 있으면 검색이고
     * 다른 조건은 보지 않습니다(보드 08-02, 이름이 맞는 맛객 먼저 → 추천순). 비운 조건은 기본값(추천순·전체)입니다.
     *
     * @param latitude 내 위치(NEARBY일 때만 씀). 모르면 비우고, 그러면 내 주변 맛객은 없습니다.
     * @param areas 내 활동 지역을 주소와 견줄 모양(MY_AREA일 때만 씀, 화면 models/region areaMatchOf).
     * @param tasteOrTrustOnly true면 취향 태그가 겹치거나(취향 %가 0보다 큼) 믿고 가는 맛객(TRUSTED)만 담습니다. 피드에서 구독한 맛객이 없을 때의
     *     "이런 맛객은 어때요?"가 씁니다(겹치는 맛객이 없으면 그 칸을 숨김). 검색 중에는 보지 않습니다.
     * @param cursor 앞 묶음 응답의 nextCursor. 처음 묶음이면 비웁니다.
     */
    public record BrowseRequest(
            TasterSort sort,
            TasterFocus focus,
            TasterScope scope,
            SubscriptionFilter subscription,
            @Size(max = 100) String query,
            Double latitude,
            Double longitude,
            @Size(max = AppRules.PROFILE_ACTIVITY_AREAS_MAX) List<@Valid AreaRequest> areas,
            Boolean tasteOrTrustOnly,
            @Size(max = 200) String cursor) {
        public boolean isTasteOrTrustOnly() {
            return Boolean.TRUE.equals(tasteOrTrustOnly);
        }

        public TasterSort sortOrDefault() {
            return sort == null ? TasterSort.TASTE : sort;
        }

        public TasterFocus focusOrDefault() {
            return focus == null ? TasterFocus.ALL : focus;
        }

        public TasterScope scopeOrDefault() {
            return scope == null ? TasterScope.ALL : scope;
        }

        public SubscriptionFilter subscriptionOrDefault() {
            return subscription == null ? SubscriptionFilter.ALL : subscription;
        }

        public List<AreaMatch> areaMatches() {
            return areas == null
                    ? List.of()
                    : areas.stream()
                            .map(area -> new AreaMatch(area.sidoNames(), area.parts()))
                            .toList();
        }
    }

    /**
     * 활동 지역 한 곳을 주소·다른 활동 지역과 견줄 모양입니다(PlaceDirectory.AreaMatch).
     *
     * @param sidoNames 시·도의 짧은 이름과 공식 이름("서울", "서울특별시")
     * @param parts 시·도 아래 이름("마포구", "연남동"). 비었으면 시·도만 봅니다.
     */
    public record AreaRequest(
            @NotEmpty @Size(max = 4) List<@NotBlank @Size(max = 50) String> sidoNames,
            @Size(max = 4) List<@NotBlank @Size(max = 50) String> parts) {}

    /**
     * 맛객 탭 한 묶음입니다(ListSlice.APP_PAGE_SIZE명씩). nextCursor를 다음 요청의 cursor로 보내고 null이면 끝입니다.
     *
     * @param totalCount 조건에 드는 맛객 전체 수("검색 결과 N명")
     * @param hasTravelers 공개 기록이 있는 맛객 중 여행·드라이브 맛객이 있는지(없으면 지역 고르기에서 그 항목을 숨김, 다른 조건과 상관없음)
     * @param featured 둘러보기 첫 묶음의 추천 맛객 한 명(TasterService.browse). 검색 중이거나 첫 묶음이 아니거나 모두 구독 중이면 null
     */
    public record BrowsePage(
            List<TasterView> items, String nextCursor, int totalCount, boolean hasTravelers, TasterView featured) {}
}
