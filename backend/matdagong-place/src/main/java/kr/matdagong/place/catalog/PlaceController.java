package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import jakarta.validation.Valid;
import java.util.List;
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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 장소 검색·상세와 화면별로 나눠 받는 장소 목록 API입니다. 앱을 켤 때 모든 장소를 한 번에 보내지 않고(2026-12-14) 발견은 보이는
 * 지도 범위나 검색어로, 피드는 기록 묶음으로, 맛객 프로필은 그 맛객 기록만, 내 지도는 내가 표시한 곳만 보냅니다.
 */
@RestController
@RequestMapping("/api/v1/places")
public class PlaceController {
    private final PlaceQueryService places;
    private final PlaceBrowseService browse;

    public PlaceController(PlaceQueryService places, PlaceBrowseService browse) {
        this.places = places;
        this.browse = browse;
    }

    /** 발견 지도·목록: 검색어가 있으면 지역과 상관없이 찾고, 없으면 south·west·north·east 범위 안만 보냅니다. */
    @GetMapping
    public List<PlaceView> search(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Double south,
            @RequestParam(required = false) Double west,
            @RequestParam(required = false) Double north,
            @RequestParam(required = false) Double east) {
        return places.search(q, MapArea.of(south, west, north, east), AuthenticatedAccount.id(jwt));
    }

    /** 피드·스토리 기록 묶음입니다. 구독한 맛객 목록이 길 수 있어 POST 본문으로 받습니다(조회만 함). */
    @PostMapping("/feed")
    public FeedPage feed(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody FeedRequest request) {
        return browse.feed(AuthenticatedAccount.id(jwt), request);
    }

    /** 구독한 맛객 스토리 재료입니다(맛객마다 기간 안 기록과 최근 몇 개). 구독 목록을 본문으로 받습니다(조회만 함). */
    @PostMapping("/stories")
    public List<FeedItem> stories(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody StoryRequest request) {
        return browse.stories(AuthenticatedAccount.id(jwt), request);
    }

    /** 맛객 탭 숫자(기록 수·분야·내 주변·내 지역)입니다. 내 위치·활동 지역을 본문으로 받습니다(조회만 함). */
    @PostMapping("/taster-stats")
    public List<TasterRecordStats> tasterStats(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TasterStatsRequest request) {
        return browse.tasterStats(
                AuthenticatedAccount.id(jwt), request.latitude(), request.longitude(), request.areasOrEmpty());
    }

    /** 그 맛객이 공개로 기록한 장소입니다(맛객 프로필·추천 맛집). */
    @GetMapping("/tasters/{tasterId}")
    public List<PlaceView> byTaster(@AuthenticationPrincipal Jwt jwt, @PathVariable String tasterId) {
        return browse.byTaster(tasterId, AuthenticatedAccount.id(jwt));
    }

    /** 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소입니다(내 지도·별로였던 곳). */
    @GetMapping("/marked")
    public List<PlaceView> marked(@AuthenticationPrincipal Jwt jwt) {
        return browse.marked(AuthenticatedAccount.id(jwt));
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
