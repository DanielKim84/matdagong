package kr.matdagong.community.subscription;

import static kr.matdagong.community.subscription.SubscriptionModels.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.profile.ProfileQueries;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 구독 관계(user_subscriptions)와 구독 회차(user_subscription_history)를 한 DB 트랜잭션으로 함께 갱신합니다.
 * 끝난 회차 정리·자동 연장은 1시간마다 도는 예약 작업({@link #expireEndedSubscriptions})이 하고(2026-12-22 점검 10번: 그동안 목록을 열
 * 때마다 읽기 요청 안에서 모든 사람 몫을 정리함), 목록 조회는 읽기 전용으로 회차의 end_dt를 보고 지금 이용 중인지만 판단합니다
 * (SubscriptionQueries). 구독을 바꾸는 요청(신청·해지·해지 예약)은 그 구독자 몫만 먼저 정리해 끝난 구독 위에서 판단하지 않게 합니다.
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
    /** 예약 작업이 여러 서버에서 겹쳐 돌지 않게 잡는 트랜잭션 잠금 이름입니다(hashtext로 숫자 열쇠를 만듦). */
    static final String EXPIRY_LOCK = "subscription:expire";

    private final JdbcTemplate jdbc;
    private final NotificationService notifications;
    private final SubscriptionPlanCatalog plans;

    public SubscriptionService(
            @CommunityDatabase JdbcTemplate jdbc, NotificationService notifications, SubscriptionPlanCatalog plans) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.plans = plans;
    }

    /**
     * 구독 한 건(SubscriptionView)을 읽는 SELECT입니다. 이어 읽기 위치에 쓰려고 이번 구독 시작 시각(started_dt)도 읽습니다. 내 구독
     * 목록 · ID 묶음 · 맛객 한 명은 모두 SubscriptionQueries.MINE_FROM(장소 모듈 스토리 줄·피드 구독 갈래와 같은 조건)을 씁니다.
     */
    private static final String VIEW_SELECT =
            """
            SELECT s.subscription_id, s.target_account_id, p.nickname, s.subscription_type, s.started_dt,
                   s.auto_renew, s.free_after_end, period.term_months, period.price_amt,
                   period.start_dt, period.end_dt, %s AS hidden_by_reports
            """
                            .formatted(ProfileQueries.hiddenFromOthers("s.target_account_id"))
                    + SubscriptionQueries.MINE_FROM;

    /**
     * 구독 관리 목록(보드 16-01) 한 묶음(ListSlice.APP_PAGE_SIZE명)입니다. 서버가 구독 종류로 거르고 최근에 구독한 것부터 줄 세워
     * 나눠 줍니다(2026-12-22: 그동안 전체를 보내고 화면이 무료·유료로 거름). 칩의 수는 ID 묶음({@link #marks})으로 셉니다.
     *
     * @param type 무료·유료만 볼 때의 구독 종류입니다. null이면 모두입니다.
     * @param cursor 앞 묶음의 nextCursor(ListCursor: 이번 구독 시작 시각 · 구독 ID). 비었으면 첫 묶음이고, 형식이 틀리면 400입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public ListSlice<SubscriptionView> subscriptions(UUID subscriberId, SubscriptionType type, String cursor) {
        ListCursor after = ListCursor.parseOr(cursor, ListCursor.NEWEST);
        List<Object> args = new ArrayList<>(List.of(subscriberId));
        if (type != null) args.add(type.name());
        args.add(after.atUtc());
        args.add(after.id());
        args.add(ListSlice.APP_PAGE_SIZE + 1);
        List<SubscriptionRow> rows = jdbc.query(
                VIEW_SELECT
                        + (type == null ? "" : "  AND s.subscription_type = ?\n")
                        + "  AND (s.started_dt, s.subscription_id) < (?, ?)\n"
                        + SubscriptionQueries.MINE_ORDER
                        + "LIMIT ?",
                (rs, row) -> subscriptionRow(rs),
                args.toArray());
        ListSlice<SubscriptionRow> slice = ListSlice.of(rows, ListSlice.APP_PAGE_SIZE, item -> new ListCursor(
                        item.startedAt(), item.view().subscriptionId())
                .encode());
        return new ListSlice<>(slice.items().stream().map(SubscriptionRow::view).toList(), slice.nextCursor());
    }

    /**
     * 화면 곳곳의 "구독 중인지" 표시에 쓰는 내 구독 ID 묶음입니다(로그인할 때 한 번, 장소 모듈 내 장소 ID 묶음과 같은 방식). 내용은
     * 맛객 ID와 무료 자리 둘뿐이라 구독이 많아도 가볍고, 구독 관리 목록과 같은 조건·순서입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public SubscriptionMarks marks(UUID subscriberId) {
        List<MarkRow> rows = markRows(subscriberId, false);
        return new SubscriptionMarks(
                rows.stream().map(row -> row.slot().targetAccountId()).toList(),
                freeSlot(rows),
                freeAfterEndSlot(rows));
    }

    /**
     * 맛객 한 명에 대한 내 구독과 무료 자리 둘입니다(맛객 프로필 · 구독을 바꾼 뒤 그 한 명만 다시 물을 때). 구독 중이 아니면
     * subscription이 null입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public TasterSubscription ofTaster(UUID subscriberId, UUID tasterId) {
        List<SubscriptionView> views = jdbc.query(
                VIEW_SELECT + "  AND s.target_account_id = ?",
                (rs, row) -> subscriptionRow(rs).view(),
                subscriberId,
                tasterId);
        List<MarkRow> slots = markRows(subscriberId, true);
        return new TasterSubscription(views.isEmpty() ? null : views.get(0), freeSlot(slots), freeAfterEndSlot(slots));
    }

    private static SubscriptionRow subscriptionRow(ResultSet rs) throws SQLException {
        return new SubscriptionRow(
                new SubscriptionView(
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
                JdbcTimes.instant(rs, "started_dt"));
    }

    /**
     * ID 묶음용으로 내 구독을 짧게 읽습니다(목록과 같은 조건 · 순서).
     *
     * @param slotsOnly true면 무료 구독과 "끝나면 무료로 이어 가기"를 건 구독(합쳐 많아야 두 건)만 읽습니다.
     */
    private List<MarkRow> markRows(UUID subscriberId, boolean slotsOnly) {
        return jdbc.query(
                "SELECT s.subscription_id, s.target_account_id, p.nickname, s.subscription_type, s.free_after_end\n"
                        + SubscriptionQueries.MINE_FROM
                        + (slotsOnly ? "  AND (s.subscription_type = 'FREE' OR s.free_after_end)\n" : "")
                        + SubscriptionQueries.MINE_ORDER,
                (rs, row) -> new MarkRow(
                        new SubscriptionSlot(
                                rs.getObject("subscription_id", UUID.class),
                                rs.getObject("target_account_id", UUID.class),
                                rs.getString("nickname")),
                        SubscriptionType.valueOf(rs.getString("subscription_type")),
                        rs.getBoolean("free_after_end")),
                subscriberId);
    }

    /** 무료로 구독 중인 맛객입니다(uk_user_subscriptions_active_free라 많아야 하나). */
    private static SubscriptionSlot freeSlot(List<MarkRow> rows) {
        return rows.stream()
                .filter(row -> row.type() == SubscriptionType.FREE)
                .map(MarkRow::slot)
                .findFirst()
                .orElse(null);
    }

    /** "끝나면 무료로 이어 가기"를 건 유료 구독입니다(uk_user_subscriptions_free_after_end라 많아야 하나). */
    private static SubscriptionSlot freeAfterEndSlot(List<MarkRow> rows) {
        return rows.stream()
                .filter(MarkRow::freeAfterEnd)
                .map(MarkRow::slot)
                .findFirst()
                .orElse(null);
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
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public SubscriberPage subscribers(UUID targetAccountId, String cursor) {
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
                JOIN user_subscription_history period ON period.subscription_id = s.subscription_id AND %s
                WHERE s.target_account_id = ? AND s.subscription_st = 'ACTIVE'%s
                ORDER BY s.subscription_type DESC, s.started_dt DESC, s.subscription_id DESC
                LIMIT ?
                """
                        .formatted(
                                ProfileQueries.AVATAR_ID,
                                ProfileQueries.hiddenFromOthers("s.subscriber_id"),
                                SubscriptionQueries.currentPeriod("s"),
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
                            rs.getBoolean("auto_renew"));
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
                JOIN user_subscription_history period ON period.subscription_id = s.subscription_id AND %s
                WHERE s.target_account_id = ? AND s.subscription_st = 'ACTIVE'
                """
                        .formatted(SubscriptionQueries.currentPeriod("s")),
                (rs, row) -> new int[] {rs.getInt("paid"), rs.getInt("free")},
                targetAccountId);
        return new SubscriberPage(slice.items(), slice.nextCursor(), counts[0], counts[1]);
    }

    /**
     * 무료 구독을 바로 끝냅니다. 유료 구독은 환불이 없어 바로 끝내지 않고 해지 예약(updateRenewal)으로 끝냅니다. 종료일이 지난
     * 유료 구독이 예약 작업 전이라 아직 활성으로 남아 409가 나지 않도록 이 구독자 몫을 먼저 정리합니다(무료로 이어 가기를 골랐으면
     * 무료가 되어 해지됨).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void cancelSubscription(UUID subscriberId, UUID subscriptionId) {
        expireEnded(subscriberId);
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
        expireEnded(subscriberId);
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
     * 무료로 구독 중인 맛객을 유료로 신청하면 같은 구독을 유료로 바꿉니다(upgradeToPaid, 무료 자리가 빔). 예약 작업 전이라 끝난
     * 회차가 남아 있으면 "이미 구독 중"으로 막히지 않도록 이 구독자 몫을 먼저 정리합니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public SubscribeResult subscribe(UUID subscriberId, SubscribeRequest request) {
        expireEnded(subscriberId);
        UUID targetId = request.targetAccountId();
        if (subscriberId.equals(targetId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "내 프로필은 구독할 수 없어요.");
        }
        // 신고가 쌓여 가려진 맛객은 맛객 목록에서 빠지므로, 화면에 남은 링크로 들어와도 없는 맛객처럼 구독을 받지 않습니다.
        // 이미 구독 중인 관계는 그대로 둡니다(가림은 운영팀 확인 전 임시 조치라 구독자의 구독을 끊지 않음).
        if (!ProfileQueries.exists(jdbc, targetId) || ProfileQueries.isHiddenFromOthers(jdbc, targetId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "구독할 맛객을 찾을 수 없어요.");
        }
        // 둘 중 한쪽이 상대를 차단했으면 구독을 받지 않습니다(TasterBlockService). 차단당한 쪽에 차단 사실을 알리지 않도록 없는
        // 맛객과 같은 답을 줍니다. 내가 차단한 맛객은 프로필이 열리지 않아 화면에서는 이 요청이 오지 않습니다.
        if (isBlockedBetween(subscriberId, targetId)) {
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
     * 끝난 회차를 정리하는 예약 작업입니다(매시 정각, 2026-12-22 점검 10번. 처음엔 1분마다였으나 개발 DB(Neon)가 잠들지 못해 사용자 결정으로 줄임). 그동안 목록·맛객 목록·로그인 없는 공개 보기를 열 때마다 읽기
     * 요청 안에서 모든 사람 몫을 쓰기 트랜잭션으로 정리했는데, 아무도 앱을 열지 않으면 만료·연장이 늦어지고 결제를 붙이면 남의 요청
     * 안에서 결제가 돌 수 있어 따로 돌립니다. 읽기는 정리 전이어도 end_dt로 끝난 회차를 이용 중으로 보지 않고, 이어 갈 구독(자동 연장·무료로
     * 이어 가기)만 이 작업이 이어 줄 때까지 이용 중으로 봅니다(SubscriptionQueries.RENEWAL_GRACE).
     *
     * <p>서버가 여러 대면 같은 시각에 함께 깨어나므로, 트랜잭션 잠금(pg_try_advisory_xact_lock)을 먼저 잡은 한 대만 정리하고 나머지는
     * 기다리지 않고 바로 돌아갑니다(다음 차례에 다시 시도). 잠금은 트랜잭션이 끝나면 풀립니다. 같은 회차를 두 번 처리하지 않는 것은 회차
     * 행 갱신 조건(period_st = 'ACTIVE')도 지키지만, 결제를 붙이면 한 대만 돌아야 같은 회차를 두 번 결제하지 않습니다. 잠금 이름은 정책
     * 문서 판 번호 잠금(PolicyDocuments, "policy:종류")과 같은 hashtext 방식입니다.
     *
     * @return 이번에 정리했으면 true, 다른 서버가 정리 중이라 건너뛰었으면 false
     */
    @Scheduled(cron = "0 0 * * * *", zone = KoreaTime.ZONE_NAME)
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public boolean expireEndedSubscriptions() {
        Boolean locked =
                jdbc.queryForObject("SELECT pg_try_advisory_xact_lock(hashtext(?))", Boolean.class, EXPIRY_LOCK);
        if (!Boolean.TRUE.equals(locked)) return false;
        expireEnded(null);
        return true;
    }

    /**
     * 만료 시각이 지난 회차를 끝내고, 그 구독은 끝내거나(다시 신청할 수 있게) "끝나면 무료로 이어 가기"를 골랐으면 무료 구독으로
     * 바꿉니다. 활성 구독에는 늘 활성 회차가 하나 있으므로(신청·취소가 둘을 함께 바꿈), 이번에 끝난 회차의 구독만 바꿉니다. 활성 구독
     * 전체를 훑지 않고 끝난 회차만 찾습니다(idx_subscription_history_active_end).
     *
     * <p>자동 연장(auto_renew)이 켜진 유료 구독은 같은 개월 수의 다음 회차를 엽니다. 정식 결제 전이라 결제는 하지 않고 그 상품의
     * 지금 가격만 회차에 남깁니다.
     * 결제를 붙이면 여기서 다시 결제하고(포인트가 구독료 전액 이상이면 포인트, 아니면 카드), 0원으로 쓰던 구독은 결제 수단이
     * 없으므로 연장하지 않고 끝냅니다(docs/subscription-payment.md).
     *
     * @param subscriberId 이 구독자 몫만 정리합니다(구독을 바꾸는 요청). null이면 모든 사람 몫입니다(예약 작업).
     */
    private void expireEnded(UUID subscriberId) {
        List<EndedSubscription> ended = jdbc.query(
                """
                WITH expired AS (
                    UPDATE user_subscription_history
                    SET period_st = 'EXPIRED'
                    WHERE period_st = 'ACTIVE' AND end_dt <= now()
                      AND (?::uuid IS NULL OR subscription_id IN (
                          SELECT subscription_id FROM user_subscriptions WHERE subscriber_id = ?::uuid))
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
                        JdbcTimes.instant(rs, "end_dt")),
                subscriberId,
                subscriberId);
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
     * 자동 연장: 끝난 회차와 같은 개월 수로 다음 회차를 엽니다(정식 결제 전이라 결제 없이 그 상품 가격만 남김). 끝난 날부터 이어 붙여
     * 예약 작업이 늦게 돈 몇 분도 회차에 들어가게 하고, 서버가 오래 멈춰 있어 그 회차도 이미 지났다면 지금부터 엽니다.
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

    /** 두 계정 가운데 한쪽이라도 상대를 차단했는지입니다(taster_blocks). */
    private boolean isBlockedBetween(UUID first, UUID second) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                """
                SELECT EXISTS (
                    SELECT 1 FROM taster_blocks
                    WHERE (blocker_account_id = ? AND blocked_account_id = ?)
                       OR (blocker_account_id = ? AND blocked_account_id = ?)
                )
                """,
                Boolean.class,
                first,
                second,
                second,
                first));
    }

    /**
     * 두 계정 사이의 구독을 양쪽 모두 지웁니다(맛객 차단, TasterBlockService.block). 탈퇴(WithdrawalService)처럼 회차 이력을 먼저
     * 지우고 구독 행을 지웁니다. 해지 예약과 달리 남은 기간 없이 바로 끊깁니다. 정식 결제를 붙이면 남은 기간 환불을 여기서 함께
     * 정합니다(docs/subscription-payment.md).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void endBetween(UUID first, UUID second) {
        String between =
                "(subscriber_id = ? AND target_account_id = ?) OR (subscriber_id = ? AND target_account_id = ?)";
        jdbc.update(
                "DELETE FROM user_subscription_history WHERE subscription_id IN"
                        + " (SELECT subscription_id FROM user_subscriptions WHERE " + between + ")",
                first,
                second,
                second,
                first);
        jdbc.update("DELETE FROM user_subscriptions WHERE " + between, first, second, second, first);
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

    /** 구독 목록 한 줄과 그 이어 읽기 위치(이번 구독 시작 시각, 화면에는 보내지 않음)입니다. */
    private record SubscriptionRow(SubscriptionView view, Instant startedAt) {}

    private record MarkRow(SubscriptionSlot slot, SubscriptionType type, boolean freeAfterEnd) {}

    private record EndedSubscription(
            UUID subscriptionId,
            UUID subscriberId,
            boolean autoRenew,
            boolean freeAfterEnd,
            Integer termMonths,
            Instant endAt) {}
}
