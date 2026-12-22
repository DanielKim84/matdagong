package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;

import jakarta.validation.Valid;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import kr.matdagong.common.module.PlaceDirectory;
import kr.matdagong.common.module.PlaceDirectory.RecordArea;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.community.taster.TasterService.Viewer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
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
 * 로그인 사용자에게 다른 맛객을 보여 줍니다: 맛객 탭 한 묶음(POST /browse), 화면에 보이는 맛객만(GET ?ids=), 맛객 프로필 한 명(GET /{id}).
 * 보는 사람마다 다른 장소 DB 재료(신뢰 재료·피하는 장소의 기록 수·내 주변·내 지역 기록 수)는 커뮤니티 DB 트랜잭션을 붙잡지 않도록 먼저
 * 받은 뒤 목록을 만듭니다(TasterService). 재료는 목록의 덧붙임이라 장소 DB를 읽지 못하면 빈 값으로 두고 목록은 그대로 보여 줍니다.
 */
@RestController
@RequestMapping("/api/v1/tasters")
public class TasterController {
    private static final Logger log = LoggerFactory.getLogger(TasterController.class);

    private final TasterService tasters;
    private final PlaceDirectory places;

    public TasterController(TasterService tasters, PlaceDirectory places) {
        this.tasters = tasters;
        this.places = places;
    }

    /**
     * 맛객 탭 둘러보기·검색 한 묶음입니다(20명씩, nextCursor로 이어 받음). 조회만 하지만 내 위치·활동 지역을 본문으로 받습니다. 내 주변은
     * 위치가, 내 지역은 활동 지역이 있어야 그 범위 안 기록 수를 셉니다(검색 중에는 지역 조건을 보지 않음).
     */
    @PostMapping("/browse")
    public BrowsePage browse(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody BrowseRequest request) {
        UUID accountId = AuthenticatedAccount.id(jwt);
        boolean searching = request.query() != null && !request.query().isBlank();
        RecordArea area =
                switch (searching ? TasterScope.ALL : request.scopeOrDefault()) {
                    case NEARBY -> new RecordArea(request.latitude(), request.longitude(), List.of());
                    case MY_AREA -> new RecordArea(null, null, request.areaMatches());
                    default -> null;
                };
        Map<UUID, Integer> scopeCounts =
                area == null || (!area.hasPosition() && area.areas().isEmpty())
                        ? Map.of()
                        : placeData("내 주변·내 지역 기록 수", () -> places.scopedRecordCounts(accountId, area), Map.of());
        return tasters.browse(viewer(accountId), request, scopeCounts);
    }

    /**
     * 화면에 보이는 맛객(기록 작성자·구독한 맛객·나를 구독한 사람)만 묻습니다. ids는 쉼표로 이은 계정 UUID이고 한 번에
     * TasterService.MAX_IDS개까지입니다(넘거나 형식이 틀리면 400). 요청한 순서대로, 없거나 가려진 맛객은 빼고 줍니다.
     */
    @GetMapping
    public List<TasterView> tasters(@AuthenticationPrincipal Jwt jwt, @RequestParam String ids) {
        UUID accountId = AuthenticatedAccount.id(jwt);
        return tasters.tasters(viewer(accountId), parseIds(ids));
    }

    /** 맛객 프로필 한 명입니다. 없거나(탈퇴) 신고로 가려졌거나 ID 형식이 틀리면 404입니다. */
    @GetMapping("/{tasterId}")
    public TasterView taster(@AuthenticationPrincipal Jwt jwt, @PathVariable String tasterId) {
        UUID id;
        try {
            id = UUID.fromString(tasterId);
        } catch (IllegalArgumentException invalid) {
            throw notFound();
        }
        return tasters.taster(viewer(AuthenticatedAccount.id(jwt)), id).orElseThrow(TasterController::notFound);
    }

    /** 같은 ID를 여러 번 보내도 한 번만 묻고, 보낸 순서를 지킵니다(공개 보기 PublicTasterController와 같은 규칙). */
    static List<UUID> parseIds(String ids) {
        Set<UUID> accountIds = new LinkedHashSet<>();
        for (String part : ids.split(",", -1)) {
            try {
                accountIds.add(UUID.fromString(part.trim()));
            } catch (IllegalArgumentException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_IDS);
            }
            if (accountIds.size() > TasterService.MAX_IDS) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "맛객은 한 번에 " + TasterService.MAX_IDS + "명까지 볼 수 있어요.");
            }
        }
        return List.copyOf(accountIds);
    }

    static final String INVALID_IDS = "맛객 ID를 확인해 주세요.";

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "맛객 정보를 찾을 수 없어요.");
    }

    private Viewer viewer(UUID accountId) {
        return new Viewer(
                accountId,
                placeData("맛객 신뢰 재료", () -> places.trustStats(accountId), Map.of()),
                placeData("피하는 장소의 기록 수", () -> places.avoidedRecordCounts(accountId), Map.of()));
    }

    private static <T> T placeData(String label, Supplier<T> read, T fallback) {
        try {
            return read.get();
        } catch (DataAccessException exception) {
            log.warn("{}를 읽지 못해 빼고 보여 줍니다: {}", label, exception.getMessage());
            return fallback;
        }
    }
}
