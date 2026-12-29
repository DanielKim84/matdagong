package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import kr.matdagong.common.moderation.ListSlice;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 로그인하지 않은 사람이 공유 링크(화면 #place/…, #profile/…)로 연 화면이 읽는 장소 API입니다(docs/planned-features.md
 * 2장 외부 공유, 2026-12-16). 토큰 없이 열리고(SecurityConfig의 GET /api/v1/public/**), 접속 IP마다 요청 수를
 * 제한합니다(PublicApiRateLimitFilter). 응답 모양은 로그인한 같은 API(PlaceController.get·byTaster)와 같고(상세 PlaceView, 추천 맛집
 * PlaceSummaryView 20곳씩), 공개 기록만 담으며 신고로 가려진 맛객의 기록은 뺍니다. 하트·다녀온 곳 같은 보는 사람의 표시는 원래 없습니다.
 */
@RestController
@RequestMapping("/api/v1/public/places")
public class PublicPlaceController {
    private final PlaceQueryService places;
    private final PlaceBrowseService browse;

    public PublicPlaceController(PlaceQueryService places, PlaceBrowseService browse) {
        this.places = places;
        this.browse = browse;
    }

    /** 맛집 상세입니다. 없는 장소이거나 볼 수 있는 공개 기록이 하나도 없으면 404입니다. */
    @GetMapping("/{id}")
    public PlaceView get(@PathVariable String id) {
        return places.findPublicById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "장소를 찾을 수 없어요."));
    }

    /** 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객 한 명의 공개 기록입니다. 볼 수 없는 기록이면 404입니다. */
    @GetMapping("/{id}/records/{tasterId}")
    public TasterRecordView getRecord(@PathVariable String id, @PathVariable String tasterId) {
        return places.findPublicRecord(id, tasterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "기록을 찾을 수 없어요."));
    }

    /** 그 맛객이 공개로 기록한 장소를 최신순으로 20곳씩 보냅니다. 가려진 맛객이면 로그인한 목록처럼 빈 목록입니다. */
    @GetMapping("/tasters/{tasterId}")
    public ListSlice<PlaceSummaryView> byTaster(
            @PathVariable String tasterId, @RequestParam(required = false) String cursor) {
        return browse.publicByTaster(tasterId, cursor);
    }

    /** 맛객 프로필 "맛집 지도"의 핀과 묶음입니다(로그인한 주소 PlaceController.tasterPins와 같고 보는 사람 없이 봄). */
    @GetMapping("/tasters/{tasterId}/pins")
    public TasterPins tasterPins(
            @PathVariable String tasterId,
            @RequestParam(required = false) Double south,
            @RequestParam(required = false) Double west,
            @RequestParam(required = false) Double north,
            @RequestParam(required = false) Double east,
            @RequestParam(required = false) @Min(1) @Max(14) Integer zoomLevel) {
        return browse.tasterPins(tasterId, null, MapArea.of(south, west, north, east), zoomLevel);
    }
}
