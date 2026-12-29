package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 장소 검색·상세와 화면별로 나눠 받는 장소 목록 API입니다. 앱을 켤 때 모든 장소를 한 번에 보내지 않고(2026-12-14) 발견은 보이는
 * 지도 범위나 검색어로 조건에 맞는 곳을 20곳씩(핀은 따로), 피드는 기록 묶음으로, 스토리 줄은 구독한 맛객 20명씩, 맛객 프로필은 그 맛객 기록을 20곳씩, 내 지도는 내가
 * 표시한 곳만 보냅니다. 목록은 카드가 그리는 것만 담은 PlaceSummaryView이고 상세만 모든 기록을 담은 PlaceView입니다(2026-12-22).
 */
@RestController
@RequestMapping("/api/v1/places")
public class PlaceController {
    private final PlaceQueryService places;
    private final PlaceBrowseService browse;
    private final PlaceDiscoverService discover;

    public PlaceController(PlaceQueryService places, PlaceBrowseService browse, PlaceDiscoverService discover) {
        this.places = places;
        this.browse = browse;
        this.discover = discover;
    }

    /**
     * 발견 지도 목록·검색 결과 한 묶음(20곳)과 전체 수입니다. 거르기·정렬을 본문으로 받습니다(조회만 함). 검색어가 있으면 지역과 상관없이
     * 찾고, 없으면 south·west·north·east 범위 안만 봅니다.
     */
    @PostMapping("/discover")
    public DiscoverPage discover(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DiscoverRequest request) {
        return discover.list(AuthenticatedAccount.id(jwt), request);
    }

    /** 발견 목록과 같은 거르기에 맞는 곳의 수만입니다(필터 화면의 "N곳 보기", 지도 범위 필수). */
    @PostMapping("/discover/count")
    public DiscoverCount discoverCount(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DiscoverRequest request) {
        return discover.count(AuthenticatedAccount.id(jwt), request);
    }

    /** 발견 지도 핀과 묶음 마커입니다(목록과 같은 거르기, 지도 범위·배율 필수). */
    @PostMapping("/discover/pins")
    public DiscoverPins discoverPins(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DiscoverRequest request) {
        return discover.pins(AuthenticatedAccount.id(jwt), request);
    }

    /**
     * 피드 기록 한 묶음(10개, 최신순)입니다. scope가 SUBSCRIBED면 구독한 맛객 기록만이고, 구독 맛객은 서버가 직접 구합니다(화면이 보내지
     * 않음). cursor는 앞 묶음의 nextCursor입니다.
     */
    @GetMapping("/feed")
    public ListSlice<PlaceSummaryView> feed(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "ALL") FeedScope scope,
            @RequestParam(required = false) String cursor) {
        return browse.feed(AuthenticatedAccount.id(jwt), scope, cursor);
    }

    /**
     * 피드 스토리 줄 한 묶음(구독한 맛객 20명, 안 본 새 기록이 있는 맛객 먼저)입니다. cursor는 앞 묶음의 nextCursor이고 형식이 틀리면
     * 400입니다.
     */
    @GetMapping("/stories")
    public ListSlice<StoryGroupView> stories(
            @AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String cursor) {
        return browse.stories(AuthenticatedAccount.id(jwt), cursor);
    }

    /** 스토리 뷰어가 띄운 기록을 본 기록으로 남깁니다(다음 스토리 줄의 안 본 새 기록 수·순서에 씀). */
    @PostMapping("/stories/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void storySeen(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody StorySeenRequest request) {
        browse.markStorySeen(AuthenticatedAccount.id(jwt), request);
    }

    /** 그 맛객이 공개로 기록한 장소를 최신순으로 20곳씩 보냅니다(맛객 프로필·추천 맛집). cursor는 앞 묶음의 nextCursor입니다. */
    @GetMapping("/tasters/{tasterId}")
    public ListSlice<PlaceSummaryView> byTaster(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String tasterId,
            @RequestParam(required = false) String cursor) {
        return browse.byTaster(tasterId, AuthenticatedAccount.id(jwt), cursor);
    }

    /**
     * 맛객 프로필 "맛집 지도"의 핀과 묶음입니다. south~east(지도 범위)를 모두 주면 그 안을 배율(zoomLevel)에 맞춰 보내고, 없으면 장소 수와
     * 모든 장소를 감싸는 범위만 보냅니다.
     */
    @GetMapping("/tasters/{tasterId}/pins")
    public TasterPins tasterPins(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String tasterId,
            @RequestParam(required = false) Double south,
            @RequestParam(required = false) Double west,
            @RequestParam(required = false) Double north,
            @RequestParam(required = false) Double east,
            @RequestParam(required = false) @Min(1) @Max(14) Integer zoomLevel) {
        return browse.tasterPins(
                tasterId, AuthenticatedAccount.id(jwt), MapArea.of(south, west, north, east), zoomLevel);
    }

    /** 카카오 같은 지도 제공자의 가게 ID로 맛다공 장소를 찾습니다. 맛다공에 없는 가게면 404입니다. */
    @GetMapping("/providers/{providerCode}/{providerPlaceId}")
    public PlaceView getByProvider(
            @AuthenticationPrincipal Jwt jwt, @PathVariable String providerCode, @PathVariable String providerPlaceId) {
        return places.findByProvider(providerCode, providerPlaceId, AuthenticatedAccount.id(jwt))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "맛다공에 아직 없는 가게예요."));
    }

    @GetMapping("/{id}")
    public PlaceView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return places.findById(id, AuthenticatedAccount.id(jwt))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "장소를 찾을 수 없어요."));
    }

    /** 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객 한 명의 전체 기록입니다. 볼 수 없는 기록이면 404입니다. */
    @GetMapping("/{id}/records/{tasterId}")
    public TasterRecordView getRecord(
            @AuthenticationPrincipal Jwt jwt, @PathVariable String id, @PathVariable String tasterId) {
        return places.findRecord(id, tasterId, AuthenticatedAccount.id(jwt))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "기록을 찾을 수 없어요."));
    }
}
