package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.*;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.profile.ProfileQueries;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 구독 관계(user_subscriptions)와 구독 회차(user_subscription_history)를 한 DB 트랜잭션으로 함께 갱신합니다.
 * 목록 조회도 만료된 유료 회차를 먼저 정리해야 결과가 맞으므로 쓰기 트랜잭션으로 실행합니다.
 *
 * <p>유료 구독 규칙(docs/subscription-payment.md): 고른 개월 수로 자동 연장하고, 결제한 구독료는 환불하지 않으므로 해지는
 * 바로 끝내지 않고 "해지 예약"(auto_renew=false)으로 종료일까지 쓰게 합니다. 해지 예약 때 "끝나면 무료 구독으로 이어 가기"
 * (free_after_end)를 고르면 만료 때 무료 구독으로 바꿉니다. 무료 구독은 기간이 없어 해지하면 바로 끝납니다.
 *
 * <p>정식 결제 전(2026-11-27~)에는 유료 구독을 열어 두고 요금을 받지 않습니다. 고를 수 있는 기간과 회차에 남기는 가격은 구독
 * 상품(SubscriptionPlanCatalog, 관리자 "운영 설정")이 정합니다. 무료 구독은 한 명뿐이라 여러 맛객을
 * 구독하려면 유료 구독을 쓰고, 무료로 구독 중인 맛객은 유료로 바꿀 수 있습니다(무료 자리가 빔). 유료 구독은 같은 개월 수로
 * 자동 연장하고, 회차마다 그때 상품 가격을 남깁니다(결제는 아직 하지 않음).
 */
@Service
public class SubscriptionService {
    private final JdbcTemplate jdbc;
    private final NotificationService notifications;
    private final SubscriptionPlanCatalog plans;

    public SubscriptionService(
            @CommunityDatabase JdbcTemplate jdbc, NotificationService notifications, SubscriptionPlanCatalog plans) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.plans = plans;
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public List<SubscriptionView> subscriptions(UUID subscriberId) {
        expireEndedSubscriptions();
        return jdbc.query(
                """
                SELECT s.subscription_id, s.target_account_id, p.nickname, s.subscription_type,
                       s.auto_renew, s.free_after_end, period.term_months, period.price_amt,
                       period.start_dt, period.end_dt, %s AS hidden_by_reports
                FROM user_subscriptions s
                JOIN user_profiles p ON p.account_id = s.target_account_id
                JOIN user_subscription_history period
                  ON period.subscription_id = s.subscription_id AND period.period_st = 'ACTIVE'
                WHERE s.subscriber_id = ? AND s.subscription_st = 'ACTIVE'
                ORDER BY s.started_dt DESC
                """
                        .formatted(ProfileQueries.hiddenFromOthers("s.target_account_id")),
                (rs, row) -> new SubscriptionView(
                        rs.getObject("subscription_id", UUID.class),
                        rs.getObject("target_account_id", UUID.class),
                        rs.getString("nickname"),
                        SubscriptionType.valueOf(rs.getString("subscription_type")),
                        rs.getObject("term_months", Integer.class),
                        JdbcTimes.instant(rs, "start_dt"),
                        JdbcTimes.instant(rs, "end_dt"),
                        rs.getBoolean("auto_renew"),
                        rs.getBoolean("free_after_end"),
                        rs.getBigDecimal("price_amt").longValue(),
                        rs.getBoolean("hidden_by_reports")),
                subscriberId);
    }

    /**
     * 내 맛객 프로필을 지금 이용 중인 회차로 구독 중인 사람 한 묶음(ListSlice.APP_PAGE_SIZE명)입니다(나를 구독한 사람, 보드 16-02).
     * 유료 구독자를 먼저(수익과 바로 이어지므로), 그 안에서는 최근에 구독한 사람부터 줍니다. 순서는 (subscription_type,
     * started_dt, subscription_id) 내림차순이고, 'PAID'가 'FREE'보다 뒤 글자라 내림차순이면 유료가 앞입니다(값은
     * ck_user_subscriptions_type의 둘뿐). 색인 idx_user_subscriptions_target_paging(V2_4)이 같은 순서입니다. 화면의 "유료 구독자
     * N명"·"무료 구독자 N명"·"총 구독자 N명"은 받은 묶음이 아니라 함께 주는 전체 수(paidCount·freeCount)로 그립니다.
     *
     * @param cursor 앞 묶음의 nextCursor(SubscriberCursor). 비었으면 첫 묶음입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public SubscriberPage subscribers(UUID targetAccountId, String cursor) {
        expireEndedSubscriptions();
        SubscriberCursor after = SubscriberCursor.parseOrNull(cursor);
        List<Object> args = new ArrayList<>(List.of(targetAccountId));
        if (after != null) {
            args.add(after.type().name());
            args.add(after.position().atUtc());
            args.add(after.position().id());
        }
        args.add(ListSlice.APP_PAGE_SIZE + 1);
        List<IncomingSubscriptionView> rows = jdbc.query(
                """
                SELECT s.subscription_id, s.subscriber_id, p.nickname, p.avatar_variant, %s, s.subscription_type,
                       s.started_dt, s.auto_renew, %s AS hidden_by_reports
                FROM user_subscriptions s
                JOIN user_profiles p ON p.account_id = s.subscriber_id
                JOIN user_subscription_history period
                  ON period.subscription_id = s.subscription_id AND period.period_st = 'ACTIVE'
                WHERE s.target_account_id = ? AND s.subscription_st = 'ACTIVE'%s
                ORDER BY s.subscription_type DESC, s.started_dt DESC, s.subscription_id DESC
                LIMIT ?
                """
                        .formatted(
                                ProfileQueries.AVATAR_ID,
                                ProfileQueries.hiddenFromOthers("s.subscriber_id"),
                                after == null
                                        ? ""
                                        : " AND (s.subscription_type, s.started_dt, s.subscription_id) < (?, ?, ?)"),
                (rs, row) -> {
                    UUID subscriberId = rs.getObject("subscriber_id", UUID.class);
                    // 가려진 구독자는 다른 사람에게 보이지 않아야 하므로 닉네임 · 사진을 보내지 않습니다.
                    boolean hidden = rs.getBoolean("hidden_by_reports");
                    return new IncomingSubscriptionView(
                            rs.getObject("subscription_id", UUID.class),
                            subscriberId,
                            hidden ? null : rs.getString("nickname"),
                            hidden ? null : ProfileQueries.avatarUrl(rs, subscriberId),
                            rs.getInt("avatar_variant"),
                            SubscriptionType.valueOf(rs.getString("subscription_type")),
                            JdbcTimes.instant(rs, "started_dt"),
                            rs.getBoolean("auto_renew"),
                            hidden);
                },
                args.toArray());
        ListSlice<IncomingSubscriptionView> slice = ListSlice.of(
                rows, ListSlice.APP_PAGE_SIZE, item -> SubscriberCursor.of(item).encode());
        // 목록과 같은 조건(프로필이 있고 이용 중인 회차가 있는 구독)으로 셉니다.
        int[] counts = jdbc.queryForObject(
                """
                SELECT count(*) FILTER (WHERE s.subscription_type = 'PAID') AS paid,
                       count(*) FILTER (WHERE s.subscription_type = 'FREE') AS free
                FROM user_subscriptions s
                JOIN user_profiles p ON p.account_id = s.subscriber_id
                JOIN user_subscription_history period
                  ON period.subscription_id = s.subscription_id AND period.period_st = 'ACTIVE'
                WHERE s.target_account_id = ? AND s.subscription_st = 'ACTIVE'
                """,
                (rs, row) -> new int[] {rs.getInt("paid"), rs.getInt("free")},
                targetAccountId);
        return new SubscriberPage(slice.items(), slice.nextCursor(), counts[0], counts[1]);
    }

    /**
     * 무료 구독을 바로 끝냅니다. 유료 구독은 환불이 없어 바로 끝내지 않고 해지 예약(updateRenewal)으로 끝냅니다. 종료일이 지난
     * 유료 구독이 아직 활성으로 남아 409가 나지 않도록 만료 정리를 먼저 합니다(무료로 이어 가기를 골랐으면 무료가 되어 해지됨).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void cancelSubscription(UUID subscriberId, UUID subscriptionId) {
        expireEndedSubscriptions();
        if (lockOwnedActive(subscriberId, subscriptionId) == SubscriptionType.PAID) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "유료 구독은 해지 예약으로 끝나요. 종료일까지 이용할 수 있어요.");
        }
        deactivate(subscriptionId);
    }

    /**
     * 유료 구독의 자동 연장을 끄거나(해지 예약, 종료일까지 이용) 다시 켭니다(해지 취소). 끝나면 무료 구독으로 이어 가기를
     * 고르면, 무료 구독 자리는 하나라 다른 구독에 걸어 둔 이어 가기를 풉니다(uk_user_subscriptions_free_after_end).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void updateRenewal(UUID subscriberId, UUID subscriptionId, RenewalRequest request) {
        expireEndedSubscriptions();
        if (lockOwnedActive(subscriberId, subscriptionId) != SubscriptionType.PAID) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "무료 구독은 기간이 없어 해지 예약 없이 바로 해지해요.");
        }
        boolean autoRenew = request.autoRenew();
        if (autoRenew && request.freeAfterEnd()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "무료 구독으로 이어 가기는 해지 예약할 때만 고를 수 있어요.");
        }
        if (request.freeAfterEnd()) clearFreeAfterEnd(subscriberId);
        jdbc.update(
                """
                UPDATE user_subscriptions
                SET auto_renew = ?, free_after_end = ?, upd_dt = now()
                WHERE subscription_id = ?
                """,
                autoRenew,
                request.freeAfterEnd(),
                subscriptionId);
    }

    /**
     * 구독을 신청하고 새 회차를 엽니다. 예전에 끝난 같은 맛객 구독이 있으면 그 관계 행을 다시 씁니다.
     * 무료 구독은 한 명만 둘 수 있어, 다른 맛객을 무료 구독 중이면 교체에 동의(confirmFreeReplacement)했을 때만 바꿉니다.
     * 무료로 구독 중인 맛객을 유료로 신청하면 같은 구독을 유료로 바꿉니다(upgradeToPaid, 무료 자리가 빔).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public SubscribeResult subscribe(UUID subscriberId, SubscribeRequest request) {
        expireEndedSubscriptions();
        UUID targetId = request.targetAccountId();
        if (subscriberId.equals(targetId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "내 프로필은 구독할 수 없어요.");
        }
        // 신고가 쌓여 가려진 맛객은 맛객 목록에서 빠지므로, 화면에 남은 링크로 들어와도 없는 맛객처럼 구독을 받지 않습니다.
        // 이미 구독 중인 관계는 그대로 둡니다(가림은 운영팀 확인 전 임시 조치라 구독자의 구독을 끊지 않음).
        if (!ProfileQueries.exists(jdbc, targetId) || ProfileQueries.isHiddenFromOthers(jdbc, targetId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "구독할 맛객을 찾을 수 없어요.");
        }
        // 한 구독자의 신청을 하나씩 처리해 무료 자리가 둘 생기거나, 두 번 누른 유료 신청이 동시에 열리지 않게 합니다(뒤 요청은 409).
        // 신고·태그 제안처럼 구독도 내 프로필이 있어야 하므로 잠글 프로필이 없으면 막습니다.
        if (!ProfileQueries.lock(jdbc, subscriberId)) throw ApiErrors.profileRequired();
        String subscriberNickname = ProfileQueries.nickname(jdbc, subscriberId).orElseThrow(ApiErrors::profileRequired);

        boolean isFree = request.subscriptionType() == SubscriptionType.FREE;
        Integer termMonths = plans.validatedTerm(request);
        SubscriptionType current = activeType(subscriberId, targetId);
        if (current == SubscriptionType.FREE && !isFree) {
            upgradeToPaid(subscriberId, targetId, termMonths);
            return new SubscribeResult(null);
        }
        if (current != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 구독 중인 맛객이에요.");
        }

        String replacedNickname = isFree ? replaceFreeSubscription(subscriberId, request) : null;
        Instant start = Instant.now().truncatedTo(ChronoUnit.MICROS);
        // 정식 결제 전이라 유료 구독은 고른 이용 기간과 그때 상품 가격만 회차에 남기고 실제로 결제하지는 않습니다(openPeriod).
        Instant end = isFree ? null : plusMonths(start, termMonths);
        UUID subscriptionId = activate(subscriberId, targetId, request.subscriptionType());
        UUID historyId = openPeriod(subscriptionId, request.subscriptionType(), termMonths, start, end);

        // 구독자가 신고로 가려진 동안에는 받는 사람의 구독자 목록처럼 알림 글에도 닉네임을 쓰지 않습니다.
        String subscriberName = ProfileQueries.isHiddenFromOthers(jdbc, subscriberId)
                ? ProfileQueries.HIDDEN_TASTER_NAME
                : subscriberNickname + "님";
        notifications.newSubscriber(targetId, subscriberId, subscriberName, historyId);
        return new SubscribeResult(replacedNickname);
    }

    /**
     * 만료 시각이 지난 유료 회차를 끝내고, 그 구독은 끝내거나(다시 신청할 수 있게) "끝나면 무료로 이어 가기"를 골랐으면 무료
     * 구독으로 바꿉니다. 맛객 목록의 구독자 수도 이 정리 뒤에 셉니다. 활성 구독에는 늘 활성 회차가 하나 있으므로(신청·취소가
     * 둘을 함께 바꿈), 이번에 끝난 회차의 구독만 바꿉니다. 목록을 열 때마다 불리므로 활성 구독 전체를 훑지 않고 끝난 회차만
     * 찾습니다(idx_subscription_history_active_end).
     *
     * <p>자동 연장(auto_renew)이 켜진 유료 구독은 같은 개월 수의 다음 회차를 엽니다. 정식 결제 전이라 결제는 하지 않고 그 상품의
     * 지금 가격만 회차에 남깁니다.
     * 결제를 붙이면 여기서 다시 결제하고(포인트가 구독료 전액 이상이면 포인트, 아니면 카드), 0원으로 쓰던 구독은 결제 수단이
     * 없으므로 연장하지 않고 끝냅니다(docs/subscription-payment.md).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void expireEndedSubscriptions() {
        List<EndedSubscription> ended = jdbc.query(
                """
                WITH expired AS (
                    UPDATE user_subscription_history
                    SET period_st = 'EXPIRED'
                    WHERE period_st = 'ACTIVE' AND end_dt <= now()
                    RETURNING subscription_id, term_months, end_dt
                )
                SELECT s.subscription_id, s.subscriber_id, s.auto_renew, s.free_after_end,
                       expired.term_months, expired.end_dt
                FROM user_subscriptions s
                JOIN expired ON expired.subscription_id = s.subscription_id
                WHERE s.subscription_st = 'ACTIVE'
                """,
                (rs, row) -> new EndedSubscription(
                        rs.getObject("subscription_id", UUID.class),
                        rs.getObject("subscriber_id", UUID.class),
                        rs.getBoolean("auto_renew"),
                        rs.getBoolean("free_after_end"),
                        rs.getObject("term_months", Integer.class),
                        JdbcTimes.instant(rs, "end_dt")));
        // 그냥 끝나는 구독은 한 번에 끝내고, 다음 회차를 열거나 무료로 바꾸는 구독만 하나씩 처리합니다.
        List<UUID> finished = new ArrayList<>();
        for (EndedSubscription subscription : ended) {
            if (subscription.autoRenew() && subscription.termMonths() != null) {
                renew(subscription);
            } else if (subscription.freeAfterEnd()) {
                continueAsFree(subscription);
            } else {
                finished.add(subscription.subscriptionId());
            }
        }
        if (!finished.isEmpty()) {
            jdbc.update(
                    "UPDATE user_subscriptions SET subscription_st = 'INACTIVE', upd_dt = now() WHERE subscription_id = ANY(?::uuid[])",
                    (Object) JdbcArrays.uuidParam(finished));
        }
    }

    /**
     * 다른 맛객을 무료 구독 중이면, 사용자가 교체를 확인한 경우에만 그 구독을 끝냅니다. 새 무료 구독을 고르면 유료 구독에 걸어 둔
     * "끝나면 무료로 이어 가기"도 풉니다(무료 자리는 하나이고 마지막 선택을 따름).
     *
     * @return 무료 구독이 끝난 이전 맛객의 닉네임, 없으면 null
     */
    private String replaceFreeSubscription(UUID subscriberId, SubscribeRequest request) {
        List<FreeSubscription> previousFree = jdbc.query(
                """
                SELECT s.subscription_id, s.target_account_id, p.nickname
                FROM user_subscriptions s
                JOIN user_profiles p ON p.account_id = s.target_account_id
                WHERE s.subscriber_id = ? AND s.subscription_st = 'ACTIVE'
                  AND s.subscription_type = 'FREE'
                FOR UPDATE OF s
                """,
                (rs, row) -> new FreeSubscription(
                        rs.getObject("subscription_id", UUID.class),
                        rs.getObject("target_account_id", UUID.class),
                        rs.getString("nickname")),
                subscriberId);
        boolean changingFreeTaster = previousFree.stream()
                .anyMatch(previous -> !request.targetAccountId().equals(previous.targetAccountId()));
        if (changingFreeTaster && !request.confirmFreeReplacement()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "지금 " + previousFree.get(0).nickname() + " 맛객을 무료로 구독 중이에요. 기존 무료 구독 변경을 확인해 주세요.");
        }
        clearFreeAfterEnd(subscriberId);
        String replacedNickname = null;
        for (FreeSubscription previous : previousFree) {
            replacedNickname = previous.nickname();
            deactivate(previous.subscriptionId());
        }
        return replacedNickname;
    }

    /**
     * 같은 맛객과의 관계 행은 하나(uk_user_subscriptions_pair)이므로, 예전에 끝난 구독이 있으면 그 행을 다시 켭니다. 다시 켤 때
     * 지난 구독의 해지 예약 값은 기본값(자동 연장, 이어 가기 없음)으로 되돌리고, 이번 구독 시작 시각(started_dt, 화면 "N부터 구독")도
     * 새로 적습니다. 처음 만든 시각(reg_dt)은 그대로입니다.
     */
    private UUID activate(UUID subscriberId, UUID targetId, SubscriptionType type) {
        return jdbc.queryForObject(
                """
                INSERT INTO user_subscriptions (
                    subscription_id, subscriber_id, target_account_id, subscription_st, subscription_type
                ) VALUES (?, ?, ?, 'ACTIVE', ?)
                ON CONFLICT (subscriber_id, target_account_id) DO UPDATE SET
                    subscription_st = 'ACTIVE', subscription_type = EXCLUDED.subscription_type,
                    auto_renew = TRUE, free_after_end = FALSE, started_dt = now(), upd_dt = now()
                RETURNING subscription_id
                """,
                UUID.class,
                UUID.randomUUID(),
                subscriberId,
                targetId,
                type.name());
    }

    /**
     * 자동 연장: 끝난 회차와 같은 개월 수로 다음 회차를 엽니다(정식 결제 전이라 결제 없이 그 상품 가격만 남김). 끝난 날부터 이어 붙이되, 만료 정리는
     * 따로 돌지 않고 목록·구독 요청 때만 불리므로 오랫동안 아무도 목록을 열지 않아 그 회차도 이미 지났다면 지금부터 엽니다.
     */
    private void renew(EndedSubscription subscription) {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        Instant start = subscription.endAt();
        if (!plusMonths(start, subscription.termMonths()).isAfter(now)) start = now;
        openPeriod(
                subscription.subscriptionId(),
                SubscriptionType.PAID,
                subscription.termMonths(),
                start,
                plusMonths(start, subscription.termMonths()));
    }

    /**
     * 무료로 구독 중인 맛객을 유료로 바꿉니다. 같은 구독 행을 유료로 바꾸고 무료 회차는 끝낸 뒤 유료 회차를 엽니다. 이 맛객이
     * 무료 자리를 쓰지 않게 되어 다른 맛객을 무료로 구독할 수 있습니다. 이미 받던 맛객이라 새 구독자 알림은 보내지 않습니다.
     */
    private void upgradeToPaid(UUID subscriberId, UUID targetId, Integer termMonths) {
        UUID subscriptionId = jdbc.queryForObject(
                """
                UPDATE user_subscriptions
                SET subscription_type = 'PAID', auto_renew = TRUE, free_after_end = FALSE, upd_dt = now()
                WHERE subscriber_id = ? AND target_account_id = ? AND subscription_st = 'ACTIVE'
                RETURNING subscription_id
                """,
                UUID.class,
                subscriberId,
                targetId);
        jdbc.update(
                """
                UPDATE user_subscription_history
                SET period_st = 'CANCELED'
                WHERE subscription_id = ? AND period_st = 'ACTIVE'
                """,
                subscriptionId);
        Instant start = Instant.now().truncatedTo(ChronoUnit.MICROS);
        openPeriod(subscriptionId, SubscriptionType.PAID, termMonths, start, plusMonths(start, termMonths));
    }

    /** 이용 시작 시각에 개월 수를 더한 종료 시각(UTC 달력 기준)입니다. */
    private static Instant plusMonths(Instant start, int months) {
        return start.atZone(ZoneOffset.UTC).plusMonths(months).toInstant();
    }

    /** 구독의 새 활성 회차를 엽니다. 무료 회차는 기간이 없어 termMonths·end가 null입니다. 금액은 그때 상품 가격입니다. */
    private UUID openPeriod(
            UUID subscriptionId, SubscriptionType type, Integer termMonths, Instant start, Instant end) {
        UUID historyId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO user_subscription_history (
                    subscription_history_id, subscription_id, subscription_type,
                    term_months, period_st, price_amt, start_dt, end_dt
                ) VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?)
                """,
                historyId,
                subscriptionId,
                type.name(),
                termMonths,
                plans.priceOf(termMonths),
                start.atOffset(ZoneOffset.UTC),
                end == null ? null : end.atOffset(ZoneOffset.UTC));
        return historyId;
    }

    /**
     * 끝난 유료 구독을 같은 맛객의 무료 구독으로 바꿉니다. 무료 구독은 한 명뿐이라 다른 맛객을 무료로 구독 중이면 그 구독을
     * 끝냅니다(해지 예약할 때 화면이 이 교체를 미리 묻습니다). 이미 받던 맛객이라 새 구독자 알림은 보내지 않습니다.
     */
    private void continueAsFree(EndedSubscription subscription) {
        List<UUID> otherFree = jdbc.query(
                """
                SELECT subscription_id FROM user_subscriptions
                WHERE subscriber_id = ? AND subscription_st = 'ACTIVE' AND subscription_type = 'FREE'
                FOR UPDATE
                """,
                (rs, row) -> rs.getObject("subscription_id", UUID.class),
                subscription.subscriberId());
        otherFree.forEach(this::deactivate);
        jdbc.update(
                """
                UPDATE user_subscriptions
                SET subscription_type = 'FREE', auto_renew = TRUE, free_after_end = FALSE, upd_dt = now()
                WHERE subscription_id = ?
                """,
                subscription.subscriptionId());
        openPeriod(
                subscription.subscriptionId(),
                SubscriptionType.FREE,
                null,
                Instant.now().truncatedTo(ChronoUnit.MICROS),
                null);
    }

    /** 요청한 사용자의 활성 구독을 잠그고 종류를 돌려줍니다. 없으면 404입니다. */
    private SubscriptionType lockOwnedActive(UUID subscriberId, UUID subscriptionId) {
        List<SubscriptionType> types = jdbc.query(
                """
                SELECT subscription_type FROM user_subscriptions
                WHERE subscription_id = ? AND subscriber_id = ? AND subscription_st = 'ACTIVE'
                FOR UPDATE
                """,
                (rs, row) -> SubscriptionType.valueOf(rs.getString("subscription_type")),
                subscriptionId,
                subscriberId);
        if (types.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "구독을 찾을 수 없어요.");
        }
        return types.get(0);
    }

    /** 한 구독자의 "끝나면 무료로 이어 가기"를 모두 풉니다(무료 자리는 하나라 새로 고른 것만 남김). */
    private void clearFreeAfterEnd(UUID subscriberId) {
        jdbc.update(
                """
                UPDATE user_subscriptions
                SET free_after_end = FALSE, upd_dt = now()
                WHERE subscriber_id = ? AND free_after_end
                """,
                subscriberId);
    }

    /** 구독과 그 활성 회차를 함께 끝냅니다. 무료 구독 해지, 무료 구독 교체, 무료로 이어 가기 때의 교체가 같은 처리를 씁니다. */
    private void deactivate(UUID subscriptionId) {
        jdbc.update(
                """
                UPDATE user_subscription_history
                SET period_st = 'CANCELED'
                WHERE subscription_id = ? AND period_st = 'ACTIVE'
                """,
                subscriptionId);
        jdbc.update(
                """
                UPDATE user_subscriptions
                SET subscription_st = 'INACTIVE', upd_dt = now()
                WHERE subscription_id = ?
                """,
                subscriptionId);
    }

    /** 이 맛객을 지금 구독 중이면 그 종류, 아니면 null입니다. */
    private SubscriptionType activeType(UUID subscriberId, UUID targetId) {
        List<SubscriptionType> types = jdbc.query(
                """
                SELECT subscription_type FROM user_subscriptions
                WHERE subscriber_id = ? AND target_account_id = ? AND subscription_st = 'ACTIVE'
                """,
                (rs, row) -> SubscriptionType.valueOf(rs.getString("subscription_type")),
                subscriberId,
                targetId);
        return types.isEmpty() ? null : types.get(0);
    }

    private record FreeSubscription(UUID subscriptionId, UUID targetAccountId, String nickname) {}

    private record EndedSubscription(
            UUID subscriptionId,
            UUID subscriberId,
            boolean autoRenew,
            boolean freeAfterEnd,
            Integer termMonths,
            Instant endAt) {}
}
