package kr.matdagong.community.report;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.community.report.TasterAppealService.ModerationStatus;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 신고로 가려진 맛객의 나 탭 안내(화면 MeScreen)와 이의 신청 화면(AppealScreen)이 부릅니다. */
@RestController
public class TasterAppealController {
    private final TasterAppealService appeals;

    public TasterAppealController(TasterAppealService appeals) {
        this.appeals = appeals;
    }

    @GetMapping("/api/v1/users/me/moderation")
    public ModerationStatus status(@AuthenticationPrincipal Jwt jwt) {
        return appeals.status(AuthenticatedAccount.id(jwt));
    }

    /** 받으면 204, 가려지지 않았거나 이미 신청했거나 다시 신청할 때가 아니면 409입니다. */
    @PostMapping("/api/v1/users/me/appeals")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void appeal(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AppealRequest request) {
        appeals.appeal(AuthenticatedAccount.id(jwt), request.message());
    }

    /** 300자는 화면 AppealScreen의 MESSAGE_MAX, DB taster_appeals.message(VARCHAR(300))와 맞춥니다. */
    public record AppealRequest(@Size(max = 300, message = "300자까지 적을 수 있어요.") String message) {}
}
