package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.*;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 로그인 사용자에게 현재 구독·구독자 목록과 구독 신청, 무료 구독 해지, 유료 구독 해지 예약·취소 API를 제공합니다.
 * 유료 구독은 결제한 구독료를 환불하지 않으므로 바로 끝내지 않고 해지 예약(PUT .../renewal)으로 종료일까지 쓰게 합니다.
 */
@RestController
@RequestMapping("/api/v1/subscriptions")
public class SubscriptionController {
    private final SubscriptionService subscriptions;

    public SubscriptionController(SubscriptionService subscriptions) {
        this.subscriptions = subscriptions;
    }

    @GetMapping
    public List<SubscriptionView> subscriptions(@AuthenticationPrincipal Jwt jwt) {
        return subscriptions.subscriptions(AuthenticatedAccount.id(jwt));
    }

    /** 나를 구독한 사람 한 묶음입니다. cursor는 앞 묶음의 nextCursor(첫 묶음은 비움)이고, 형식이 틀리면 400입니다. */
    @GetMapping("/subscribers")
    public SubscriberPage subscribers(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String cursor) {
        return subscriptions.subscribers(AuthenticatedAccount.id(jwt), cursor);
    }

    @PostMapping
    public SubscribeResult subscribe(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SubscribeRequest request) {
        return subscriptions.subscribe(AuthenticatedAccount.id(jwt), request);
    }

    @DeleteMapping("/{subscriptionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelSubscription(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subscriptionId) {
        subscriptions.cancelSubscription(AuthenticatedAccount.id(jwt), subscriptionId);
    }

    @PutMapping("/{subscriptionId}/renewal")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateRenewal(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID subscriptionId,
            @Valid @RequestBody RenewalRequest request) {
        subscriptions.updateRenewal(AuthenticatedAccount.id(jwt), subscriptionId, request);
    }
}
