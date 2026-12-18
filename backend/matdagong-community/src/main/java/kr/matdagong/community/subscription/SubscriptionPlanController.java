package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.PlanOffer;

import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 판매 중인 유료 구독 상품입니다. 누구에게나 같은 공통 정보라 로그인 없이 읽습니다(공개 API, 태그 사전과 같은 이유). */
@RestController
public class SubscriptionPlanController {
    private final SubscriptionPlanCatalog plans;

    public SubscriptionPlanController(SubscriptionPlanCatalog plans) {
        this.plans = plans;
    }

    @GetMapping("/api/v1/public/subscription-plans")
    public List<PlanOffer> onSale() {
        return plans.onSale().stream()
                .map(plan -> new PlanOffer(plan.termMonths(), plan.priceAmt()))
                .toList();
    }
}
