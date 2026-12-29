package kr.matdagong.place.mine;

import static kr.matdagong.place.mine.MyPlaceModels.*;

import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.common.time.RequestZones;
import kr.matdagong.place.catalog.PlaceModels.MapArea;
import kr.matdagong.place.catalog.PlaceModels.RecordVisibility;
import kr.matdagong.place.mine.MyPlaceService.MyPlaceQuery;
import kr.matdagong.place.mine.MyPlaceService.Near;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 장소 API입니다(2026-12-22 점검 7번). 화면은 표시용 장소 ID 묶음(marks)만 들고 있고, 목록·수·지도 핀·기록 달력은 화면마다 여기서
 * 받습니다. 시각(from·to)은 ISO-8601, zone은 기기 시간대 이름(IANA, 비면 한국 시간)입니다.
 */
@RestController
@RequestMapping("/api/v1/places/mine")
public class MyPlaceController {
    private final MyPlaceService service;

    public MyPlaceController(MyPlaceService service) {
        this.service = service;
    }

    @GetMapping("/marks")
    public MyMarks marks(@AuthenticationPrincipal Jwt jwt) {
        return service.marks(AuthenticatedAccount.id(jwt));
    }

    @GetMapping("/counts")
    public MyPlaceCounts counts(@AuthenticationPrincipal Jwt jwt) {
        return service.counts(AuthenticatedAccount.id(jwt));
    }

    /**
     * 내 장소 목록 한 묶음(20곳)입니다. cursor는 앞 묶음의 nextCursor, placeId는 그 장소 한 곳만(MyPlaceService.list)입니다. south·west·
     * north·east를 모두 주면 그 지도 범위 안만 봅니다(내 지도 아래 목록 판). latitude·longitude(내 위치)를 주면 가까운 곳부터 줄 세웁니다
     * (목록 판의 "가까운 순").
     */
    @GetMapping("/list")
    public MyPlacePage list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam MyPlaceList kind,
            @RequestParam(required = false) String cuisine,
            @RequestParam(required = false) RecordVisibility visibility,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @RequestParam(required = false) String placeId,
            @RequestParam(required = false) Double south,
            @RequestParam(required = false) Double west,
            @RequestParam(required = false) Double north,
            @RequestParam(required = false) Double east,
            @RequestParam(required = false) Double latitude,
            @RequestParam(required = false) Double longitude,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String zone) {
        return service.list(
                AuthenticatedAccount.id(jwt),
                new MyPlaceQuery(
                        kind,
                        cuisine,
                        visibility,
                        from,
                        to,
                        placeId,
                        MapArea.of(south, west, north, east),
                        Near.of(latitude, longitude),
                        cursor,
                        RequestZones.zoneOf(zone)));
    }

    /** 내 지도 핀입니다. 지도 범위가 바뀔 때마다 부르므로 본문(POST)으로 받습니다(발견 지도 핀 POST /places/discover/pins와 같음). */
    @PostMapping("/pins")
    public MyPins pins(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MyPinsRequest request) {
        return service.pins(AuthenticatedAccount.id(jwt), request);
    }

    /** 기록 달력·나 탭 이번 주의 날마다 내 기록 수와 그날 대표 사진입니다(from 이상 to 미만, 45일까지). */
    @GetMapping("/record-days")
    public List<RecordDay> recordDays(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam Instant from,
            @RequestParam Instant to,
            @RequestParam(required = false) String zone) {
        return service.recordDays(AuthenticatedAccount.id(jwt), from, to, RequestZones.zoneOf(zone));
    }

    /** 카카오 가게 ID로 맛다공 장소와 내 갈래를 찾습니다(카카오 가게 목록의 이름표·기록 수, 맛다공 상세로 잇기). */
    @PostMapping("/providers/lookup")
    public List<ProviderMatch> lookup(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ProviderLookupRequest request) {
        return service.lookup(AuthenticatedAccount.id(jwt), request);
    }
}
