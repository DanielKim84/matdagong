package kr.matdagong.community.subscription;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 구독 신청·해지·해지 예약, 내 구독(ID 묶음·목록·맛객 한 명)·구독자 API의 요청·응답 자료형입니다. */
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
     * 내가 구독 중인 맛객 한 명입니다. 구독 관리 목록(SubscriptionService.subscriptions, 20명씩)과 맛객 한 명의 구독
     * ({@link TasterSubscription})이 같은 모양을 씁니다.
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
     * 무료 구독 자리 하나를 가리키는 짧은 정보입니다. 무료 구독과 "끝나면 무료로 이어 가기"는 구독자마다 많아야 한 건이라
     * (uk_user_subscriptions_active_free · uk_user_subscriptions_free_after_end) 목록 전체 없이도 화면의 확인창("지금 A 맛객을 무료로
     * 구독 중이에요" 등)이 이름을 알 수 있게 따로 보냅니다.
     */
    public record SubscriptionSlot(UUID subscriptionId, UUID targetAccountId, String targetNickname) {}

    /**
     * 화면 곳곳의 "구독 중인지" 표시(피드 구독 갈래가 비었는지 · 맛집 상세 구독 표시 · 맛객 프로필 구독 버튼 · 나 탭 수)에 쓰는 내
     * 구독 ID 묶음입니다(2026-12-22, 장소 모듈 내 장소 ID 묶음 GET /places/mine/marks와 같은 방식). 구독 관리 목록과 같은 조건(프로필이
     * 있고 지금 이용 중인 회차가 있는 구독)이라 구독 관리 칩의 수(전체 = tasterIds 수, 무료 = free가 있으면 1, 유료 = 나머지)도 이
     * 묶음으로 셉니다. 피드·스토리는 이 묶음을 서버로 보내지 않고 장소 모듈이 같은 조건(TasterDirectory.subscriptions)으로 직접 구합니다.
     *
     * @param tasterIds 구독 중인 맛객 계정 ID(최근에 구독한 것부터, 구독 관리 목록과 같은 순서)
     * @param free 지금 무료로 구독 중인 맛객. 없으면 null입니다.
     * @param freeAfterEnd "끝나면 무료로 이어 가기"를 걸어 둔 유료 구독. 없으면 null입니다.
     */
    public record SubscriptionMarks(List<UUID> tasterIds, SubscriptionSlot free, SubscriptionSlot freeAfterEnd) {}

    /**
     * 맛객 한 명에 대한 내 구독입니다(맛객 프로필의 구독 상태 줄 · 구독 관리 시트, 구독을 바꾼 뒤 그 한 명만 다시 물을 때). 구독을
     * 바꾸면 다른 맛객의 무료 구독이 풀리거나 이어 가기가 풀릴 수 있어, 화면이 ID 묶음을 고치도록 두 자리도 함께 줍니다.
     *
     * @param subscription 이 맛객을 지금 구독 중이면 그 구독, 아니면 null입니다.
     */
    public record TasterSubscription(
            SubscriptionView subscription, SubscriptionSlot free, SubscriptionSlot freeAfterEnd) {}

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
     * 구독 신청 결과입니다. 화면은 신청 뒤 그 맛객의 구독 한 건(GET /subscriptions/tasters/{id})만 다시 물으므로 새 구독 내용은
     * 돌려주지 않습니다.
     *
     * @param replacedFreeNickname 이번 신청으로 무료 구독이 끝난 이전 맛객의 닉네임입니다. 없으면 null입니다.
     */
    public record SubscribeResult(String replacedFreeNickname) {}
}
