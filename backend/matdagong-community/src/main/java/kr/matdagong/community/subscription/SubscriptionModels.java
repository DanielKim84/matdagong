package kr.matdagong.community.subscription;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 구독 신청·해지·해지 예약, 현재 구독·구독자 API의 요청·응답 자료형입니다. */
public final class SubscriptionModels {
    private SubscriptionModels() {}

    public enum SubscriptionType {
        FREE,
        PAID
    }

    /**
     * 유료 구독 상품 하나입니다(subscription_plans). 관리자 "운영 설정"이 판매 여부(onSale)까지 받고, 앱에는 판매 중인 상품만
     * {@link PlanOffer}로 보냅니다.
     *
     * @param priceAmt 한 기간의 가격(원)입니다. 정식 결제 전이라 지금은 받지 않습니다.
     */
    public record SubscriptionPlan(int termMonths, long priceAmt, boolean onSale) {}

    /**
     * 앱 구독 고르기 화면이 그리는 판매 중인 상품의 기간·가격입니다(공개 API). 판매 중인 것만 보내므로 판매 여부는 넣지 않습니다.
     */
    public record PlanOffer(int termMonths, long priceAmt) {}

    /**
     * 구독 신청입니다.
     *
     * @param termMonths 유료 구독 기간(개월)입니다. 판매 중인 상품의 기간만 받고(SubscriptionPlanCatalog), 무료 구독은 비워 둡니다.
     * @param confirmFreeReplacement 이미 다른 맛객을 무료 구독 중일 때, 그 구독을 끝내고 바꾸는 데 동의했는지입니다.
     */
    public record SubscribeRequest(
            @NotNull(message = "구독할 맛객을 선택해 주세요.") UUID targetAccountId,
            @NotNull(message = "구독 종류를 선택해 주세요.") SubscriptionType subscriptionType,
            Integer termMonths,
            boolean confirmFreeReplacement) {}

    /**
     * 내가 구독 중인 맛객 한 명입니다.
     *
     * @param autoRenew 유료 구독이 종료일에 같은 개월 수로 다시 결제되는지입니다. false면 해지 예약(종료일까지 이용)입니다. 무료는 늘 true입니다.
     * @param freeAfterEnd 해지 예약한 유료 구독이 끝나면 무료 구독으로 이어 가는지입니다.
     * @param priceAmount 지금 회차의 구독료(원)입니다. 정식 결제 전 유료 구독은 0원이라 화면이 "지금은 무료"로 보여 줍니다.
     * @param hiddenByReports 구독한 맛객이 신고로 임시로 가려졌는지입니다. 화면은 "임시로 가려진 맛객" 줄로 보이고 프로필 보기를
     *     막습니다(맛객 목록에서 빠져 프로필이 열리지 않음, 2026-12-11 사용자 결정). 해지는 그대로 할 수 있습니다.
     */
    public record SubscriptionView(
            UUID subscriptionId,
            UUID targetAccountId,
            String targetNickname,
            SubscriptionType subscriptionType,
            Integer termMonths,
            Instant startAt,
            Instant endAt,
            boolean autoRenew,
            boolean freeAfterEnd,
            long priceAmount,
            boolean hiddenByReports) {}

    /**
     * 유료 구독의 자동 연장을 끄거나(해지 예약) 다시 켭니다(해지 취소).
     *
     * @param autoRenew false면 해지 예약, true면 해지 예약 취소입니다.
     * @param freeAfterEnd 해지 예약할 때 끝나면 무료 구독으로 이어 갈지입니다. 자동 연장을 켤 때는 false여야 합니다.
     */
    public record RenewalRequest(@NotNull(message = "자동 연장 여부를 알려 주세요.") Boolean autoRenew, boolean freeAfterEnd) {}

    /**
     * 내 맛객 프로필을 구독 중인 사람 한 명입니다(나를 구독한 사람, 보드 16-02).
     *
     * @param subscribedAt 이번 구독을 시작한 시각(started_dt)입니다. 해지 뒤 다시 구독하면 그날로 바뀌고, 무료·유료를 바꿔도 그대로입니다. 화면은 "N부터 구독" 한 줄로 보여 줍니다("N개월째"는 2026-12-03에 뺌).
     * @param autoRenew 유료 구독이 종료일에 다시 이어지는지입니다. false면 해지 예약이라 화면이 "해지 예약" 알약을 붙입니다. 무료는 늘 true입니다.
     * @param hiddenByReports 구독한 사람이 신고로 임시로 가려졌는지입니다. 가려진 동안에는 닉네임 · 사진을 보내지 않고(null) 화면이
     *     "임시로 가려진 맛객"으로 보입니다(2026-12-11 사용자 결정).
     */
    public record IncomingSubscriptionView(
            UUID subscriptionId,
            UUID subscriberAccountId,
            String subscriberNickname,
            String avatar,
            int avatarVariant,
            SubscriptionType subscriptionType,
            Instant subscribedAt,
            boolean autoRenew,
            boolean hiddenByReports) {}

    /**
     * 나를 구독한 사람 한 묶음입니다(SubscriptionService.subscribers). 유료 구독자부터, 그 안에서 최근에 구독한 사람부터입니다.
     *
     * @param nextCursor 다음 묶음 요청의 cursor. 더 없으면 null입니다.
     * @param paidCount 받은 묶음과 상관없는 전체 유료 구독자 수(화면 "유료 구독자 N명")
     * @param freeCount 전체 무료 구독자 수. 화면 "총 구독자 N명"·나 탭·내 프로필 구독자 수는 둘을 더합니다.
     */
    public record SubscriberPage(
            List<IncomingSubscriptionView> items, String nextCursor, int paidCount, int freeCount) {}

    /**
     * 나를 구독한 사람 목록의 "더 보기" 위치입니다. 목록이 구독 종류(유료 먼저)로도 줄을 세우므로 공용 ListCursor(시각, ID) 앞에
     * 종류를 붙여 "PAID|마이크로초|UUID"로 주고받습니다.
     */
    record SubscriberCursor(SubscriptionType type, ListCursor position) {
        static SubscriberCursor of(IncomingSubscriptionView item) {
            return new SubscriberCursor(
                    item.subscriptionType(), new ListCursor(item.subscribedAt(), item.subscriptionId()));
        }

        /** 비어 있으면 null(첫 묶음)입니다. 형식이 틀리면 400입니다. */
        static SubscriberCursor parseOrNull(String value) {
            if (value == null || value.isBlank()) return null;
            String[] parts = value.split("\\|", 2);
            if (parts.length < 2) throw invalid();
            SubscriptionType type;
            try {
                type = SubscriptionType.valueOf(parts[0]);
            } catch (IllegalArgumentException exception) {
                throw invalid();
            }
            return new SubscriberCursor(type, ListCursor.parseOr(parts[1], ListCursor.NEWEST));
        }

        private static ResponseStatusException invalid() {
            return new ResponseStatusException(HttpStatus.BAD_REQUEST, "목록 위치를 확인해 주세요.");
        }

        String encode() {
            return type.name() + "|" + position.encode();
        }
    }

    /**
     * 구독 신청 결과입니다. 화면은 신청 뒤 구독 목록을 다시 받으므로 새 구독 내용은 돌려주지 않습니다.
     *
     * @param replacedFreeNickname 이번 신청으로 무료 구독이 끝난 이전 맛객의 닉네임입니다. 없으면 null입니다.
     */
    public record SubscribeResult(String replacedFreeNickname) {}
}
