package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.*;

import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 구독 신청에서 고를 수 있는 이용 기간 규칙입니다. */
final class SubscriptionPlans {
    /**
     * 지금 받는 유료 구독 기간(개월)입니다. 정식 결제 전에는 0원이라 기간을 고르지 않고 1개월씩 자동 연장만 받습니다
     * (docs/subscription-payment.md, 화면 models/community.ts PRELAUNCH_PAID_TERM_MONTHS). 결제를 붙이면 1·3·6·12개월로 넓히고
     * 구독 선택 화면에서 고르게 합니다(DB의 term_months CHECK는 이미 1·3·6·12를 받음).
     * 요금은 결제 연동 때 정하고, 지금은 0원으로 기록합니다(SubscriptionService.PRELAUNCH_PRICE).
     */
    private static final Set<Integer> PAID_TERMS = Set.of(1);

    private SubscriptionPlans() {}

    /** 무료 구독은 기간을 고르지 않고(null), 유료 구독은 PAID_TERMS에 있는 기간만 받습니다. */
    static Integer validatedTerm(SubscribeRequest request) {
        if (request.subscriptionType() == SubscriptionType.FREE) {
            if (request.termMonths() != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "무료 구독에는 기간을 고를 수 없어요.");
            }
            return null;
        }
        if (request.termMonths() == null || !PAID_TERMS.contains(request.termMonths())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "정식 결제 전에는 유료 구독을 1개월씩만 받아요.");
        }
        return request.termMonths();
    }
}
