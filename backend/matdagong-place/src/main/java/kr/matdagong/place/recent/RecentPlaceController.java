package kr.matdagong.place.recent;

import static kr.matdagong.place.recent.RecentPlaceModels.*;

import jakarta.validation.Valid;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 최근 본 장소를 남기는 API입니다. 목록은 내 장소 목록(GET /places/mine/list?kind=RECENT)으로 받습니다. */
@RestController
@RequestMapping("/api/v1/places/recent")
public class RecentPlaceController {
    private final RecentPlaceService recentPlaces;

    public RecentPlaceController(RecentPlaceService recentPlaces) {
        this.recentPlaces = recentPlaces;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rememberRecent(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody RecentPlaceRequest request) {
        recentPlaces.remember(AuthenticatedAccount.id(jwt), request.placeId());
    }
}
