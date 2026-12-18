package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.notification.NotificationModels.NotificationType;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.setting.OperationSettingsStore;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

/** 무료·유료 구독 신청, 무료 구독 교체, 무료 구독 해지, 유료 구독 해지 예약·무료로 이어 가기, 만료 처리를 실제 스키마로 확인합니다. */
class SubscriptionServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private static final UUID FIRST_TASTER = UUID.fromString("20000000-0000-0000-0000-000000000001");
    private static final UUID SECOND_TASTER = UUID.fromString("20000000-0000-0000-0000-000000000002");

    private NotificationService notifications;
    private SubscriptionService service;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_subscriptions, user_notifications");
        profile(ME, "나");
        profile(FIRST_TASTER, "골목맛객");
        profile(SECOND_TASTER, "면요리맛객");
        notifications = new NotificationService(jdbc, new OperationSettingsStore(jdbc));
        service = new SubscriptionService(jdbc, notifications, new SubscriptionPlanCatalog(jdbc));
    }

    @Test
    void 무료_구독을_신청하면_현재_구독에_보이고_맛객에게_새_구독자_알림이_간다() {
        SubscribeResult result = service.subscribe(ME, free(FIRST_TASTER, false));

        assertThat(result.replacedFreeNickname()).isNull();
        SubscriptionView subscription = only(service.subscriptions(ME));
        assertThat(subscription.targetNickname()).isEqualTo("골목맛객");
        assertThat(subscription.subscriptionType()).isEqualTo(SubscriptionType.FREE);
        assertThat(subscription.endAt()).isNull();
        assertThat(service.subscribers(FIRST_TASTER, null).items())
                .singleElement()
                .satisfies(view -> {
                    assertThat(view.subscriberNickname()).isEqualTo("나");
                    assertThat(view.subscriptionId()).isEqualTo(subscription.subscriptionId());
                    // 화면이 "N부터 구독"을 보여 주도록 이번 구독 시작 시각을 함께 줍니다.
                    assertThat(view.subscribedAt()).isNotNull();
                });
        assertThat(notifications.list(FIRST_TASTER, null, KoreaTime.ZONE).items())
                .singleElement()
                .satisfies(item -> {
                    assertThat(item.notificationType()).isEqualTo(NotificationType.NEW_SUBSCRIBER);
                    assertThat(item.message()).isEqualTo("나님이 나를 구독했어요.");
                });
    }

    @Test
    void 다른_맛객으로_무료_구독을_바꾸려면_사용자_확인이_필요하다() {
        service.subscribe(ME, free(FIRST_TASTER, false));

        assertStatus(
                () -> service.subscribe(ME, free(SECOND_TASTER, false)),
                HttpStatus.CONFLICT,
                "지금 골목맛객 맛객을 무료로 구독 중이에요. 기존 무료 구독 변경을 확인해 주세요.");
        SubscribeResult replaced = service.subscribe(ME, free(SECOND_TASTER, true));

        assertThat(replaced.replacedFreeNickname()).isEqualTo("골목맛객");
        assertThat(service.subscriptions(ME)).singleElement().satisfies(view -> assertThat(view.targetAccountId())
                .isEqualTo(SECOND_TASTER));
    }

    @Test
    void 기간_자기_구독_중복_신청을_한국어_문구로_거부한다() {
        assertStatus(
                () -> service.subscribe(ME, new SubscribeRequest(FIRST_TASTER, SubscriptionType.PAID, 2, false)),
                HttpStatus.BAD_REQUEST,
                "지금 고를 수 있는 구독 기간이 아니에요. 다시 골라 주세요.");
        assertStatus(
                () -> service.subscribe(ME, new SubscribeRequest(FIRST_TASTER, SubscriptionType.PAID, 3, false)),
                HttpStatus.BAD_REQUEST,
                "지금 고를 수 있는 구독 기간이 아니에요. 다시 골라 주세요.");
        assertStatus(
                () -> service.subscribe(ME, new SubscribeRequest(FIRST_TASTER, SubscriptionType.FREE, 1, false)),
                HttpStatus.BAD_REQUEST,
                "무료 구독에는 기간을 고를 수 없어요.");
        assertStatus(() -> service.subscribe(ME, free(ME, false)), HttpStatus.BAD_REQUEST, "내 프로필은 구독할 수 없어요.");

        service.subscribe(ME, paid(FIRST_TASTER));
        assertStatus(() -> service.subscribe(ME, paid(FIRST_TASTER)), HttpStatus.CONFLICT, "이미 구독 중인 맛객이에요.");
    }

    @Test
    void 같은_맛객을_유료로_동시에_두_번_신청하면_뒤_요청은_앞_요청을_기다렸다가_409로_끝난다() {
        // 앞 요청처럼 구독자 잠금을 잡고 구독과 활성 회차를 연 채 커밋 전에 멈춰 둡니다.
        assertStatus(
                () -> callBlockedByUncommitted(
                        other -> {
                            other.queryForList(
                                    "SELECT account_id FROM user_profiles WHERE account_id = ? FOR UPDATE", ME);
                            openPaidSubscription(other, ME);
                        },
                        () -> service.subscribe(ME, paid(FIRST_TASTER))),
                HttpStatus.CONFLICT,
                "이미 구독 중인 맛객이에요.");
        assertThat(activeHistoryCount()).isEqualTo(1);
    }

    @Test
    void 신고로_가려진_맛객은_새로_구독할_수_없다() {
        jdbc.update(
                "INSERT INTO taster_moderations (account_id, review_requested_at, hidden_at) VALUES (?, now(), now())",
                FIRST_TASTER);

        assertStatus(() -> service.subscribe(ME, free(FIRST_TASTER, false)), HttpStatus.NOT_FOUND, "구독할 맛객을 찾을 수 없어요.");
        assertThat(activeHistoryCount()).isZero();
    }

    @Test
    void 프로필이_없는_사용자의_구독_신청은_프로필을_먼저_만들라고_안내한다() {
        UUID withoutProfile = UUID.fromString("10000000-0000-0000-0000-000000000009");

        assertStatus(
                () -> service.subscribe(withoutProfile, paid(FIRST_TASTER)),
                HttpStatus.CONFLICT,
                "맛객 프로필을 먼저 만들어 주세요.");
        assertThat(activeHistoryCount()).isZero();
    }

    @Test
    void 해지_예약한_유료_회차는_만료되면_목록에서_빠지고_같은_맛객을_다시_구독할_수_있다() {
        service.subscribe(ME, paid(FIRST_TASTER));
        UUID first = only(service.subscriptions(ME)).subscriptionId();
        service.updateRenewal(ME, first, new RenewalRequest(false, false));
        service.subscribe(ME, free(SECOND_TASTER, false));
        UUID free = service.subscriptions(ME).stream()
                .filter(view -> view.targetAccountId().equals(SECOND_TASTER))
                .findFirst()
                .orElseThrow()
                .subscriptionId();
        endPaidPeriods();

        // 끝난 유료 구독만 빠지고, 기간이 없는 무료 구독은 그대로 이용 중입니다.
        assertThat(service.subscriptions(ME))
                .extracting(SubscriptionView::subscriptionId)
                .containsExactly(free);
        assertThat(jdbc.queryForObject(
                        "SELECT subscription_st FROM user_subscriptions WHERE subscription_id = ?",
                        String.class,
                        first))
                .isEqualTo("INACTIVE");
        service.subscribe(ME, paid(FIRST_TASTER));

        // 같은 맛객과의 관계 행은 하나라 끝난 구독 행을 다시 켭니다.
        assertThat(service.subscriptions(ME))
                .extracting(SubscriptionView::subscriptionId)
                .containsExactlyInAnyOrder(first, free);
    }

    @Test
    void 자동_연장이_켜진_유료_구독은_만료_때_같은_개월_수의_0원_회차가_이어_열린다() {
        service.subscribe(ME, paid(FIRST_TASTER));
        UUID paidId = only(service.subscriptions(ME)).subscriptionId();
        endPaidPeriods();

        assertThat(only(service.subscriptions(ME))).satisfies(view -> {
            assertThat(view.subscriptionId()).isEqualTo(paidId);
            assertThat(view.subscriptionType()).isEqualTo(SubscriptionType.PAID);
            assertThat(view.termMonths()).isEqualTo(1);
            assertThat(view.priceAmount()).isZero();
            assertThat(view.endAt()).isAfter(java.time.Instant.now());
        });
        assertThat(activeHistoryCount()).isEqualTo(1);
    }

    @Test
    void 무료로_구독_중인_맛객을_유료로_신청하면_같은_구독이_유료로_바뀌고_무료_자리가_빈다() {
        service.subscribe(ME, free(FIRST_TASTER, false));
        UUID subscriptionId = only(service.subscriptions(ME)).subscriptionId();

        service.subscribe(ME, paid(FIRST_TASTER));

        assertThat(only(service.subscriptions(ME))).satisfies(view -> {
            assertThat(view.subscriptionId()).isEqualTo(subscriptionId);
            assertThat(view.subscriptionType()).isEqualTo(SubscriptionType.PAID);
            assertThat(view.endAt()).isNotNull();
        });
        assertThat(activeHistoryCount()).isEqualTo(1);
        // 무료 자리가 비어 다른 맛객을 교체 확인 없이 무료로 구독합니다. 이미 받던 맛객이라 새 구독자 알림은 한 번뿐입니다.
        assertThat(service.subscribe(ME, free(SECOND_TASTER, false)).replacedFreeNickname())
                .isNull();
        assertThat(notifications.list(FIRST_TASTER, null, KoreaTime.ZONE).items())
                .hasSize(1);
        assertStatus(() -> service.subscribe(ME, paid(FIRST_TASTER)), HttpStatus.CONFLICT, "이미 구독 중인 맛객이에요.");
    }

    @Test
    void 무료_구독은_해지하면_바로_끝나고_없는_구독은_404로_안내한다() {
        service.subscribe(ME, free(FIRST_TASTER, false));
        UUID subscriptionId = only(service.subscriptions(ME)).subscriptionId();

        service.cancelSubscription(ME, subscriptionId);

        assertThat(service.subscriptions(ME)).isEmpty();
        assertStatus(() -> service.cancelSubscription(ME, subscriptionId), HttpStatus.NOT_FOUND, "구독을 찾을 수 없어요.");
    }

    @Test
    void 해지했다가_다시_구독하면_N부터_구독은_다시_구독한_날이다() {
        service.subscribe(ME, free(FIRST_TASTER, false));
        service.cancelSubscription(ME, only(service.subscriptions(ME)).subscriptionId());
        // 처음 구독한 날을 하루 전으로 옮겨, 다시 구독한 시각과 구분합니다.
        jdbc.update(
                "UPDATE user_subscriptions SET reg_dt = now() - INTERVAL '1 day', started_dt = now() - INTERVAL '1 day'");

        service.subscribe(ME, free(FIRST_TASTER, false));

        Instant firstCreated = jdbc.queryForObject("SELECT reg_dt FROM user_subscriptions", Timestamp.class)
                .toInstant();
        assertThat(service.subscribers(FIRST_TASTER, null).items())
                .singleElement()
                .satisfies(view -> assertThat(view.subscribedAt()).isAfter(firstCreated.plus(1, ChronoUnit.HOURS)));
    }

    @Test
    void 유료_구독은_바로_해지하지_않고_해지_예약으로_종료일까지_이용하며_예약을_취소할_수_있다() {
        service.subscribe(ME, paid(FIRST_TASTER));
        UUID subscriptionId = only(service.subscriptions(ME)).subscriptionId();
        assertThat(only(service.subscriptions(ME)).autoRenew()).isTrue();

        assertStatus(
                () -> service.cancelSubscription(ME, subscriptionId),
                HttpStatus.CONFLICT,
                "유료 구독은 해지 예약으로 끝나요. 종료일까지 이용할 수 있어요.");
        service.updateRenewal(ME, subscriptionId, new RenewalRequest(false, false));

        // 해지 예약해도 종료일까지는 그대로 이용 중입니다.
        assertThat(only(service.subscriptions(ME))).satisfies(view -> {
            assertThat(view.autoRenew()).isFalse();
            assertThat(view.freeAfterEnd()).isFalse();
        });
        service.updateRenewal(ME, subscriptionId, new RenewalRequest(true, false));
        assertThat(only(service.subscriptions(ME)).autoRenew()).isTrue();

        assertStatus(
                () -> service.updateRenewal(ME, subscriptionId, new RenewalRequest(true, true)),
                HttpStatus.BAD_REQUEST,
                "무료 구독으로 이어 가기는 해지 예약할 때만 고를 수 있어요.");
        service.subscribe(ME, free(SECOND_TASTER, false));
        UUID freeId = service.subscriptions(ME).stream()
                .filter(view -> view.targetAccountId().equals(SECOND_TASTER))
                .findFirst()
                .orElseThrow()
                .subscriptionId();
        assertStatus(
                () -> service.updateRenewal(ME, freeId, new RenewalRequest(false, false)),
                HttpStatus.BAD_REQUEST,
                "무료 구독은 기간이 없어 해지 예약 없이 바로 해지해요.");
    }

    @Test
    void 끝나면_무료로_이어_가기를_고른_유료_구독은_만료_때_무료_구독으로_바뀌고_기존_무료_구독은_끝난다() {
        service.subscribe(ME, paid(FIRST_TASTER));
        UUID paidId = only(service.subscriptions(ME)).subscriptionId();
        service.subscribe(ME, free(SECOND_TASTER, false));
        service.updateRenewal(ME, paidId, new RenewalRequest(false, true));
        endPaidPeriods();

        // 무료 자리는 하나라 골목맛객이 무료로 이어 가고 면요리맛객 무료 구독은 끝납니다. 구독 행은 그대로 씁니다.
        assertThat(only(service.subscriptions(ME))).satisfies(view -> {
            assertThat(view.subscriptionId()).isEqualTo(paidId);
            assertThat(view.subscriptionType()).isEqualTo(SubscriptionType.FREE);
            assertThat(view.endAt()).isNull();
            assertThat(view.autoRenew()).isTrue();
            assertThat(view.freeAfterEnd()).isFalse();
        });
        assertThat(activeHistoryCount()).isEqualTo(1);
    }

    @Test
    void 새_무료_구독을_고르면_유료_구독에_걸어_둔_무료로_이어_가기가_풀린다() {
        service.subscribe(ME, paid(FIRST_TASTER));
        UUID paidId = only(service.subscriptions(ME)).subscriptionId();
        service.updateRenewal(ME, paidId, new RenewalRequest(false, true));

        service.subscribe(ME, free(SECOND_TASTER, false));
        endPaidPeriods();

        assertThat(only(service.subscriptions(ME)).targetAccountId()).isEqualTo(SECOND_TASTER);
    }

    @Test
    void 나를_구독한_사람은_20명씩_유료_먼저_최근_구독부터_나눠_주고_유료_무료_수는_전체로_준다() {
        // 유료 7명, 무료 18명(그중 일곱은 같은 시각에 구독해 묶음 경계에 걸침)과 끝난 구독 하나입니다.
        for (int index = 0; index < 26; index++) {
            UUID subscriber = new UUID(0x3000_0000_0000_0000L, index);
            profile(subscriber, "구독자" + index);
            boolean paid = index < 7;
            UUID subscriptionId = UUID.randomUUID();
            jdbc.update(
                    """
                    INSERT INTO user_subscriptions (subscription_id, subscriber_id, target_account_id, subscription_st,
                                                    subscription_type, started_dt)
                    VALUES (?, ?, ?, ?, ?, now() - ?::interval)
                    """,
                    subscriptionId,
                    subscriber,
                    FIRST_TASTER,
                    index == 25 ? "INACTIVE" : "ACTIVE",
                    paid ? "PAID" : "FREE",
                    Math.min(index, 18) + " hours");
            jdbc.update(
                    """
                    INSERT INTO user_subscription_history (subscription_history_id, subscription_id, subscription_type,
                                                           term_months, period_st, price_amt, start_dt, end_dt)
                    VALUES (?, ?, ?, ?, 'ACTIVE', 0, now() - INTERVAL '1 day', ?)
                    """,
                    UUID.randomUUID(),
                    subscriptionId,
                    paid ? "PAID" : "FREE",
                    paid ? 1 : null,
                    paid ? Timestamp.from(Instant.now().plus(20, ChronoUnit.DAYS)) : null);
        }

        SubscriberPage first = service.subscribers(FIRST_TASTER, null);
        SubscriberPage last = service.subscribers(FIRST_TASTER, first.nextCursor());

        assertThat(first.items()).hasSize(20);
        assertThat(last.items()).hasSize(5);
        assertThat(last.nextCursor()).isNull();
        List<IncomingSubscriptionView> all = new ArrayList<>(first.items());
        all.addAll(last.items());
        assertThat(all).extracting(IncomingSubscriptionView::subscriptionId).doesNotHaveDuplicates();
        // 유료 7명이 먼저 오고, 같은 종류 안에서는 최근에 구독한 사람부터입니다.
        assertThat(all).hasSize(25);
        assertThat(all.subList(0, 7))
                .extracting(IncomingSubscriptionView::subscriptionType)
                .containsOnly(SubscriptionType.PAID);
        assertThat(all.subList(7, 25))
                .extracting(IncomingSubscriptionView::subscriptionType)
                .containsOnly(SubscriptionType.FREE);
        assertThat(all.subList(0, 7))
                .isSortedAccordingTo(Comparator.comparing(IncomingSubscriptionView::subscribedAt)
                        .reversed());
        assertThat(all.subList(7, 25))
                .isSortedAccordingTo(Comparator.comparing(IncomingSubscriptionView::subscribedAt)
                        .reversed());
        // 수는 어느 묶음이든 받은 줄과 상관없는 전체 수입니다(끝난 구독은 빠짐).
        for (SubscriberPage page : List.of(first, last)) {
            assertThat(page.paidCount()).isEqualTo(7);
            assertThat(page.freeCount()).isEqualTo(18);
        }
        assertStatus(() -> service.subscribers(FIRST_TASTER, "BOGUS|1|x"), HttpStatus.BAD_REQUEST, "목록 위치를 확인해 주세요.");
    }

    private static SubscriptionView only(List<SubscriptionView> views) {
        assertThat(views).hasSize(1);
        return views.get(0);
    }

    private static SubscribeRequest free(UUID target, boolean confirmReplacement) {
        return new SubscribeRequest(target, SubscriptionType.FREE, null, confirmReplacement);
    }

    private static SubscribeRequest paid(UUID target) {
        return new SubscribeRequest(target, SubscriptionType.PAID, 1, false);
    }

    /** 다른 트랜잭션(other)에서 FIRST_TASTER 유료 구독과 그 활성 회차를 엽니다. */
    private static void openPaidSubscription(JdbcTemplate other, UUID subscriberId) {
        UUID subscriptionId = UUID.randomUUID();
        other.update(
                """
                INSERT INTO user_subscriptions (
                    subscription_id, subscriber_id, target_account_id, subscription_st, subscription_type
                ) VALUES (?, ?, ?, 'ACTIVE', 'PAID')
                """,
                subscriptionId,
                subscriberId,
                FIRST_TASTER);
        other.update(
                """
                INSERT INTO user_subscription_history (
                    subscription_history_id, subscription_id, subscription_type,
                    term_months, period_st, price_amt, start_dt, end_dt
                ) VALUES (?, ?, 'PAID', 1, 'ACTIVE', 0, now(), now() + INTERVAL '1 month')
                """,
                UUID.randomUUID(),
                subscriptionId);
    }

    /** 유료 회차의 종료일을 지난 시각으로 옮깁니다. 다음 목록 조회가 만료를 처리합니다. */
    private static void endPaidPeriods() {
        jdbc.update(
                """
                UPDATE user_subscription_history
                SET start_dt = now() - INTERVAL '2 months', end_dt = now() - INTERVAL '1 minute'
                WHERE subscription_type = 'PAID' AND period_st = 'ACTIVE'
                """);
    }

    private static int activeHistoryCount() {
        return jdbc.queryForObject(
                "SELECT count(*) FROM user_subscription_history WHERE period_st = 'ACTIVE'", Integer.class);
    }

    private static void profile(UUID accountId, String nickname) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
    }

    private static void assertStatus(ThrowingCallable call, HttpStatus status, String detail) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
            assertThat(exception.getStatusCode()).isEqualTo(status);
            assertThat(exception.getReason()).isEqualTo(detail);
        });
    }
}
