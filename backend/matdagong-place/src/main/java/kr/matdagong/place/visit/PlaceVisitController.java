package kr.matdagong.place.visit;

import java.util.List;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.place.catalog.PlaceModels.PlaceMarkView;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 내 다녀온 곳(빠른 저장·기록한 적 있는 곳) 목록과 다녀온 곳에서 빼기 API입니다. */
@RestController
@RequestMapping("/api/v1/places")
public class PlaceVisitController {
    private final PlaceVisitService visits;

    public PlaceVisitController(PlaceVisitService visits) {
        this.visits = visits;
    }

    @GetMapping("/visits")
    public List<PlaceMarkView> visits(@AuthenticationPrincipal Jwt jwt) {
        return visits.visitedPlaces(AuthenticatedAccount.id(jwt));
    }

    /** 다녀온 곳에서 뺍니다. 이미 빠졌어도 204입니다. */
    @DeleteMapping("/visits/{placeId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void forget(@AuthenticationPrincipal Jwt jwt, @PathVariable String placeId) {
        visits.forgetVisit(AuthenticatedAccount.id(jwt), placeId);
    }
}
