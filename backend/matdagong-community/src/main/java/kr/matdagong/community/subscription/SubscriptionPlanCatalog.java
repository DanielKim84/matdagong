package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.SubscribeRequest;
import static kr.matdagong.community.subscription.SubscriptionModels.SubscriptionPlan;
import static kr.matdagong.community.subscription.SubscriptionModels.SubscriptionType;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.cache.CachedValue;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.community.CommunityDatabase;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 유료 구독 상품(subscription_plans)입니다. 기간(1·3·6·12개월)은 DB에 정해 두고, 관리자 "운영 설정"에서 상품마다 판매를 켜고 끄고 가격을
 * 정합니다(2026-12-17 사용자 결정). 앱은 판매 중인 상품만 고르게 하고(공개 API), 구독 회차에는 그때 가격을 남깁니다. 실제 결제는 아직
 * 붙이지 않았습니다(docs/subscription-payment.md).
 */
@Service
public class SubscriptionPlanCatalog {
    /** 관리자가 정할 수 있는 한 기간의 가격 상한(원)입니다. DB 칼럼은 NUMERIC(12, 2)입니다. */
    static final long MAX_PRICE = 1_000_000;

    private final JdbcTemplate jdbc;
    private final CachedValue<List<SubscriptionPlan>> plans;

    public SubscriptionPlanCatalog(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.plans = new CachedValue<>(this::load, Duration.ofMinutes(1));
    }

    /** 모든 상품(기간 순)입니다. 관리자 화면이 씁니다. */
    public List<SubscriptionPlan> all() {
        return plans.get();
    }

    /** 앱에서 고를 수 있는 상품(기간 순)입니다. */
    public List<SubscriptionPlan> onSale() {
        return plans.get().stream().filter(SubscriptionPlan::onSale).toList();
    }

    /** 무료 구독은 기간을 고르지 않고(null), 유료 구독은 판매 중인 상품의 기간만 받습니다. */
    Integer validatedTerm(SubscribeRequest request) {
        if (request.subscriptionType() == SubscriptionType.FREE) {
            if (request.termMonths() != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "무료 구독에는 기간을 고를 수 없어요.");
            }
            return null;
        }
        boolean available = request.termMonths() != null
                && onSale().stream().anyMatch(plan -> plan.termMonths() == request.termMonths());
        if (!available) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지금 고를 수 있는 구독 기간이 아니에요. 다시 골라 주세요.");
        }
        return request.termMonths();
    }

    /** 이 기간 상품의 지금 가격입니다. 판매를 끈 상품도 이미 쓰는 구독의 자동 연장에는 그 가격을 씁니다. 무료 회차는 0원입니다. */
    BigDecimal priceOf(Integer termMonths) {
        if (termMonths == null) return BigDecimal.ZERO;
        return BigDecimal.valueOf(plans.get().stream()
                .filter(plan -> plan.termMonths() == termMonths)
                .findFirst()
                .orElseThrow()
                .priceAmt());
    }

    /** 판매 중인 상품이 하나도 없게는 바꾸지 않습니다(유료 구독을 아예 못 하게 되므로). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void update(int termMonths, long priceAmt, boolean onSale, UUID adminId) {
        if (priceAmt < 0 || priceAmt > MAX_PRICE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "가격은 0원부터 %,d원까지 정할 수 있어요.".formatted(MAX_PRICE));
        }
        List<SubscriptionPlan> current = load();
        SubscriptionPlan before = current.stream()
                .filter(plan -> plan.termMonths() == termMonths)
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "없는 구독 상품이에요."));
        boolean othersOnSale = current.stream().anyMatch(plan -> plan.termMonths() != termMonths && plan.onSale());
        if (!onSale && !othersOnSale) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "판매 중인 상품이 하나는 있어야 해요.");
        }
        jdbc.update(
                """
                UPDATE subscription_plans SET price_amt = ?, on_sale = ?, updated_dt = now(), updated_by = ?
                WHERE term_months = ?
                """,
                priceAmt,
                onSale,
                adminId,
                termMonths);
        AdminActionLogs.write(
                jdbc,
                adminId,
                "PLAN_CHANGE",
                "PLAN",
                String.valueOf(termMonths),
                null,
                before.priceAmt() + "원/" + (before.onSale() ? "판매" : "중지") + " → " + priceAmt + "원/"
                        + (onSale ? "판매" : "중지"));
        plans.invalidate();
    }

    private List<SubscriptionPlan> load() {
        return jdbc.query(
                "SELECT term_months, price_amt, on_sale FROM subscription_plans ORDER BY term_months",
                (rs, row) -> new SubscriptionPlan(
                        rs.getInt("term_months"), rs.getBigDecimal("price_amt").longValue(), rs.getBoolean("on_sale")));
    }
}
