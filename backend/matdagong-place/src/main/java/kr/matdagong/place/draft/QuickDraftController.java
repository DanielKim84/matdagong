package kr.matdagong.place.draft;

import static kr.matdagong.place.draft.QuickDraftModels.*;

import jakarta.validation.Valid;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.place.kakao.KakaoPlaceVerifier;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 빠른 기록에 담는 장소의 저장·삭제 API를 제공합니다. 겹치는지는 저장할 때 확인합니다(409). */
@RestController
@RequestMapping("/api/v1/places/drafts")
public class QuickDraftController {
    private final QuickDraftService drafts;
    private final KakaoPlaceVerifier kakaoPlaces;

    public QuickDraftController(QuickDraftService drafts, KakaoPlaceVerifier kakaoPlaces) {
        this.drafts = drafts;
        this.kakaoPlaces = kakaoPlaces;
    }

    /**
     * 카카오 장소 확인은 외부 호출이라 DB 트랜잭션(Service)에 들어가기 전에 여기서 먼저 끝냅니다. 저장한 장소 ID만 돌려주고, 빠른 저장
     * 목록은 내 장소 목록(GET /places/mine/list?kind=TO_RECORD)의 다녀온 곳 줄에 붙여 받습니다.
     */
    @PostMapping
    public QuickDraftSaved saveDraft(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody QuickPlaceDraftRequest request) {
        return drafts.saveDraft(AuthenticatedAccount.id(jwt), kakaoPlaces.verify(request), request);
    }

    @DeleteMapping("/{providerPlaceId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteDraft(
            @AuthenticationPrincipal Jwt jwt, @PathVariable String providerPlaceId, @RequestParam String providerCode) {
        drafts.discardDraft(AuthenticatedAccount.id(jwt), providerCode, providerPlaceId);
    }
}
