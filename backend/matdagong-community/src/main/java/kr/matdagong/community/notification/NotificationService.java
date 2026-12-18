package kr.matdagong.community.notification;

import static kr.matdagong.community.notification.NotificationModels.*;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.module.RecordNotifier.MenuReportKind;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.text.Texts;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileQueries;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 알림 스냅샷과 사용자별 읽음·삭제 상태를 관리합니다.
 * 알림은 서버 이벤트(기록 저장·공개, 구독 신청, 신고 누적 가림·풀림, 이의 신청 답변, 태그 제안·가게 제보 처리)에서만 만듭니다.
 * 받는 사람이 끈 종류(구독 맛객 새 기록·새 구독자)는 만들지 않습니다(user_notification_settings, 행이 없으면 기본값).
 * 보관 기간이 지난 알림은 목록·수에서 조건으로 빼고, 실제 삭제는 매일 정리 작업(deleteExpired) 한 곳에서만 합니다. 알림을 만들
 * 때마다 표 전체를 지우지 않습니다.
 */
@Service
public class NotificationService {
    /** 설정 행이 없는 계정의 값입니다. user_notification_settings 칼럼 기본값과 같게 둡니다. */
    private static final NotificationSettings DEFAULT_SETTINGS = new NotificationSettings(true, true, false);
    // 알림을 눌렀을 때 이동할 대상 종류(target_type)입니다. 화면(models/community.ts UserNotification.targetType)이 이 값으로
    // 장소 상세·내 구독자 화면을 열고, DB ck_user_notifications_target_type도 같은 값만 받습니다.
    private static final String PLACE_TARGET = "PLACE";
    private static final String MY_SUBSCRIBERS_TARGET = "MY_SUBSCRIBERS";
    /** 기록한 맛객의 프로필을 찾지 못했을 때 구독자 알림에 쓰는 이름입니다. */
    private static final String UNKNOWN_TASTER_NAME = "맛객";

    /**
     * 같은 받는 사람·이벤트 키의 알림이 이미 있으면 새로 만들지 않습니다(uk_user_notifications_recipient_event). 다만 보관 기간이
     * 지나 아직 매일 정리(deleteExpired) 전인 행이면 그 행을 새 알림으로 바꿔 씁니다(예전에 알림을 만들 때마다 지난 알림을 지운 뒤
     * 넣던 것과 같은 결과).
     */
    private static final String ON_EVENT_CONFLICT =
            """
            ON CONFLICT (recipient_account_id, event_key) DO UPDATE SET
                notification_type = EXCLUDED.notification_type, title = EXCLUDED.title, message = EXCLUDED.message,
                target_type = EXCLUDED.target_type, target_id = EXCLUDED.target_id, expires_at = EXCLUDED.expires_at,
                created_at = now(), read_at = NULL
            WHERE user_notifications.expires_at <= now()
            """;

    /**
     * 이 맛객(자리표시자 하나)을 구독 중이고, 구독 맛객 새 기록 알림을 끄지 않은 사용자입니다. 알림을 만드는 쓰기 중에 만료 정리
     * (SubscriptionService.expireEndedSubscriptions)를 따로 돌리지 않도록, 끝난 유료 회차는 end_dt로 직접 거릅니다.
     * 다만 종료일이 지났어도 자동 연장(auto_renew)이거나 끝나면 무료로 이어 가기(free_after_end)를 고른 구독은 만료 정리 때 이어지므로
     * (다음 회차 · 무료 구독) 아직 정리 전이어도 구독 중으로 보고 알립니다. 해지한 무료 구독(subscription_st INACTIVE)과
     * 취소된 회차(period_st CANCELED)는 위 조건에서 빠지고, 해지 예약만 한 유료 구독은 종료일까지만 받습니다.
     */
    private static final String SUBSCRIBERS_TO_NOTIFY =
            """
            SELECT DISTINCT subscription.subscriber_id
            FROM user_subscriptions subscription
            JOIN user_subscription_history period
              ON period.subscription_id = subscription.subscription_id
             AND period.period_st = 'ACTIVE'
            LEFT JOIN user_notification_settings setting
              ON setting.account_id = subscription.subscriber_id
            WHERE subscription.target_account_id = ?
              AND subscription.subscription_st = 'ACTIVE'
              AND (period.end_dt IS NULL OR period.end_dt > now()
                   OR subscription.auto_renew OR subscription.free_after_end)
              AND COALESCE(setting.notify_taster_new_place, TRUE)
            """;

    private static final String NOTIFICATION_COLUMNS =
            "notification_id, notification_type, title, message, target_type, target_id, created_at, read_at";
    private static final RowMapper<NotificationView> NOTIFICATION_MAPPER = (rs, row) -> new NotificationView(
            rs.getObject("notification_id", UUID.class),
            NotificationType.valueOf(rs.getString("notification_type")),
            rs.getString("title"),
            rs.getString("message"),
            rs.getString("target_type"),
            rs.getString("target_id"),
            JdbcTimes.instant(rs, "created_at"),
            JdbcTimes.instant(rs, "read_at"));

    private final JdbcTemplate jdbc;
    private final OperationSettings settings;

    public NotificationService(@CommunityDatabase JdbcTemplate jdbc, OperationSettings settings) {
        this.jdbc = jdbc;
        this.settings = settings;
    }

    /** 저장한 설정이 없으면 기본값(구독 맛객 새 기록·새 구독자 켬, 소식·이벤트 끔)을 돌려줍니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public NotificationSettings settings(UUID accountId) {
        return jdbc.query(
                """
                SELECT notify_taster_new_place, notify_new_subscriber, notify_service_news
                FROM user_notification_settings WHERE account_id = ?
                """,
                rs -> rs.next()
                        ? new NotificationSettings(
                                rs.getBoolean("notify_taster_new_place"),
                                rs.getBoolean("notify_new_subscriber"),
                                rs.getBoolean("notify_service_news"))
                        : DEFAULT_SETTINGS,
                accountId);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public NotificationSettings updateSettings(UUID accountId, NotificationSettings request) {
        jdbc.update(
                """
                INSERT INTO user_notification_settings (
                    account_id, notify_taster_new_place, notify_new_subscriber, notify_service_news
                ) VALUES (?, ?, ?, ?)
                ON CONFLICT (account_id) DO UPDATE SET
                    notify_taster_new_place = EXCLUDED.notify_taster_new_place,
                    notify_new_subscriber = EXCLUDED.notify_new_subscriber,
                    notify_service_news = EXCLUDED.notify_service_news,
                    upd_dt = now()
                """,
                accountId,
                request.tasterNewPlace(),
                request.newSubscriber(),
                request.serviceNews());
        return settings(accountId);
    }

    /**
     * 알림함 한 묶음(ListSlice.APP_PAGE_SIZE개, 최근 것부터)입니다. cursor가 비었으면 첫 묶음이고, 앞 묶음의 nextCursor를 받으면 그
     * 뒤를 줍니다. 묶음마다 보관 기간 안 알림 전체의 안 읽은 수·전체 수·날마다 수를 함께 줘서, 화면이 일부만 받아도 날짜 띠의 "N개"·
     * "지난 알림 N개"와 "모두 지우기"를 전체 기준으로 보여 줍니다. 보관 기간이 지난 알림은 조건으로 빼고, 실제 삭제는 매일 정리
     * 작업(deleteExpired)이 합니다. 줄 순서는 (created_at, notification_id) 내림차순이고 색인
     * idx_user_notifications_recipient_paging(V2_4)이 같은 순서입니다.
     *
     * @param zone 날마다 수를 나눌 시간대. 화면이 기기 시간대를 보내 날짜 띠(utils/dateGroups groupByDay, 기기 자정 기준)와 같게 셉니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public NotificationFeed list(UUID recipientId, String cursor, ZoneId zone) {
        ListCursor before = ListCursor.parseOr(cursor, ListCursor.NEWEST);
        List<NotificationView> rows = jdbc.query(
                """
                SELECT %s FROM user_notifications
                WHERE recipient_account_id = ? AND expires_at > now() AND (created_at, notification_id) < (?, ?)
                ORDER BY created_at DESC, notification_id DESC
                LIMIT ?
                """
                        .formatted(NOTIFICATION_COLUMNS),
                NOTIFICATION_MAPPER,
                recipientId,
                before.atUtc(),
                before.id(),
                ListSlice.APP_PAGE_SIZE + 1);
        ListSlice<NotificationView> slice = ListSlice.of(
                rows, ListSlice.APP_PAGE_SIZE, item -> new ListCursor(item.createdAt(), item.notificationId())
                        .encode());
        List<DayCount> dayCounts = new ArrayList<>();
        int[] unread = {0};
        jdbc.query(
                """
                SELECT (created_at AT TIME ZONE ?)::date AS day, count(*) AS total,
                       count(*) FILTER (WHERE read_at IS NULL) AS unread
                FROM user_notifications
                WHERE recipient_account_id = ? AND expires_at > now()
                GROUP BY 1 ORDER BY 1 DESC
                """,
                rs -> {
                    dayCounts.add(new DayCount(rs.getObject("day", LocalDate.class), rs.getInt("total")));
                    unread[0] += rs.getInt("unread");
                },
                zone.getId(),
                recipientId);
        int totalCount = dayCounts.stream().mapToInt(DayCount::count).sum();
        return new NotificationFeed(slice.items(), slice.nextCursor(), unread[0], totalCount, dayCounts);
    }

    /** 보관 기간이 지나지 않은 안 읽은 알림 수입니다. list의 unreadCount와 같은 기준입니다(알림함을 열지 않았을 때 종 아이콘 점). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public UnreadCount unreadCount(UUID recipientId) {
        Integer count = jdbc.queryForObject(
                """
                SELECT count(*) FROM user_notifications
                WHERE recipient_account_id = ? AND expires_at > now() AND read_at IS NULL
                """,
                Integer.class,
                recipientId);
        return new UnreadCount(count == null ? 0 : count);
    }

    /**
     * 새 기록을 남긴 본인에게 등록 완료 알림을 만듭니다(설정과 관계없이). 장소 모듈이 저장을 마친 뒤 부르고(RecordNotifier),
     * 기록 ID를 이벤트 키로 써서 같은 기록은 한 번만 알립니다. 지웠다가 다시 남긴 기록은 새 기록이라 다시 알립니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void recordCreated(UUID authorId, RecordEvent record) {
        String placeName = record.placeName().trim();
        insert(
                authorId,
                NotificationType.PLACE_RECORD_CREATED,
                "맛집 등록이 완료됐어요.",
                placeName + "의 맛있는 이야기를 확인해 보세요.",
                PLACE_TARGET,
                record.placeId(),
                "record-created:" + record.recordId());
    }

    /**
     * 기록이 처음 공개됐을 때 구독자(새 기록 알림을 끄지 않은 사람)에게 알립니다. 처음 공개인지는 장소 모듈이
     * restaurant_records.first_published_at으로 정해 기록마다 한 번만 부르고, 여기서도 기록 ID 키로 한 번 더 막습니다. 구독자가
     * 많아도 한 번의 INSERT … SELECT로 만듭니다(이벤트 키는 "record-published:기록 ID:구독자 ID").
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void recordPublished(UUID authorId, RecordEvent record) {
        String placeName = record.placeName().trim();
        String tasterName = ProfileQueries.nickname(jdbc, authorId).orElse(UNKNOWN_TASTER_NAME);
        jdbc.update(
                """
                INSERT INTO user_notifications (
                    recipient_account_id, notification_type, title, message, target_type, target_id, event_key, expires_at
                )
                SELECT subscriber_id, ?, ?, ?, ?, ?, ? || subscriber_id::text, now() + make_interval(days => ?)
                FROM (%s) subscribers
                %s
                """
                        .formatted(SUBSCRIBERS_TO_NOTIFY, ON_EVENT_CONFLICT),
                NotificationType.TASTER_NEW_PLACE.name(),
                "구독 중인 맛객이 새 기록을 남겼어요.",
                tasterName + " 맛객이 " + placeName + Texts.objectParticle(placeName) + " 등록했어요.",
                PLACE_TARGET,
                record.placeId(),
                "record-published:" + record.recordId() + ":",
                keepDays(),
                authorId);
    }

    /**
     * 신고가 쌓여 자동으로 가려졌다고 본인에게 알립니다. 운영 안내라 알림 설정과 관계없이 보내고,
     * eventKey(가린 시각)로 같은 가림의 알림은 한 번만 만듭니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void hiddenByReports(UUID recipientId, String eventKey) {
        insert(
                recipientId,
                NotificationType.SYSTEM_NOTICE,
                // 앱 나 탭 안내와 같은 문장(shared/app-rules.json)에 알림에서만 이의 신청 안내를 덧붙입니다.
                AppRules.MODERATION_HIDDEN_NOTICE_TITLE,
                AppRules.MODERATION_HIDDEN_NOTICE_MESSAGE + " 억울하면 나 탭에서 이의 신청을 할 수 있어요.",
                null,
                null,
                eventKey);
    }

    /** 남은 신고가 운영 설정의 자동 가림 인원 아래가 되어 가림이 풀렸다고 알립니다(ReportThresholds). 운영 안내라 알림 설정과 관계없이 보냅니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void hidingLifted(UUID recipientId, String eventKey) {
        insert(
                recipientId,
                NotificationType.SYSTEM_NOTICE,
                "내 프로필이 다시 보여요.",
                "운영팀이 신고를 확인했어요. 다른 맛객에게 내 프로필과 기록이 다시 보이고, 새 기록도 남길 수 있어요.",
                null,
                null,
                eventKey);
    }

    /** 이의 신청 처리 결과와 관리자 답변을 알립니다. 신청마다 한 번만 만듭니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void appealAnswered(UUID recipientId, UUID appealId, boolean accepted, String reply) {
        insert(
                recipientId,
                NotificationType.SYSTEM_NOTICE,
                accepted ? "이의 신청을 받아들였어요." : "이의 신청 결과를 알려 드려요.",
                reply,
                null,
                null,
                "appeal-answered:" + appealId);
    }

    /**
     * 받는 사람과 그 사람 몫의 이벤트 ID(태그 제안 ID·가게 제보 ID)입니다. 한 번의 관리자 처리로 여러 사람에게 알릴 때 씁니다.
     */
    public record Recipient(UUID accountId, UUID eventId) {}

    /**
     * 태그·매장 이용 정보 제안의 검토 결과를 묶음의 신청한 사람마다 알립니다(TagRequestModeration). 운영 안내라 알림 설정과
     * 관계없이 보내고, 제안마다 한 번만 만듭니다. 여러 사람이어도 한 번에 넣습니다.
     *
     * @param requesters 신청한 사람과 그 사람의 제안 ID입니다.
     * @param note 관리자가 남긴 안내(없으면 null)입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void tagRequestAnswered(List<Recipient> requesters, String tagName, boolean approved, String note) {
        String title;
        String message;
        if (!approved) {
            title = "제안한 태그를 넣지 않기로 했어요.";
            message = note != null ? note : "'" + tagName + "'은 이번에는 넣지 않기로 했어요. 제안해 주셔서 고마워요.";
        } else {
            title = "제안한 태그가 추가됐어요.";
            message = "이제 '" + tagName + "' 태그를 고를 수 있어요.";
        }
        insertAll(requesters.stream()
                .map(requester -> new Notice(
                        requester.accountId(),
                        NotificationType.SYSTEM_NOTICE,
                        title,
                        message,
                        null,
                        null,
                        "tag-request:" + requester.eventId()))
                .toList());
    }

    /**
     * 맛집 상세에서 이 기록의 대표 메뉴·가격이 달라졌다는 제보를 맛객에게 알립니다(장소 PlaceReportService → RecordNotifier). 운영
     * 안내라 알림 설정과 관계없이 보내고, 알림을 누르면 그 가게 상세가 열립니다. 제보한 사람이 적은 설명은 넣지 않습니다(누가 쓴 글인지
     * 모르는 글이 그대로 가면 괴롭힘에 쓰일 수 있어, 설명은 제보 행에만 남김). eventKey에 기록을 마지막으로 고친 때(editedKey)를 넣어
     * 여러 사람이 제보해도 맛객이 기록을 고치기 전까지는 종류마다 한 번만 만듭니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void menuReported(UUID authorId, RecordEvent record, MenuReportKind kind, String editedKey) {
        boolean price = kind == MenuReportKind.WRONG_PRICE;
        insert(
                authorId,
                NotificationType.SYSTEM_NOTICE,
                price ? "대표 메뉴 가격이 달라졌다는 제보가 있어요." : "대표 메뉴가 바뀌었다는 제보가 있어요.",
                record.placeName().trim() + " 기록의 " + (price ? "메뉴 가격을" : "메뉴를") + " 확인하고, 달라졌으면 고쳐 주세요.",
                PLACE_TARGET,
                record.placeId(),
                "menu-report:" + record.recordId() + ":" + kind + ":" + editedKey);
    }

    /** 관리자 가게 제보 처리 결과입니다(관리자 화면의 고친 내용 반영 · 폐업으로 표시 · 반영 안 함, AdminPlaceReportController). */
    public enum PlaceReportAnswer {
        FIXED,
        CLOSED,
        KEPT
    }

    /**
     * 가게 제보 처리 결과를 제보한 사람마다 알립니다. 알림을 누르면 그 가게 상세가 열립니다. 제보마다 한 번만 만들고, 여러 사람이어도
     * 한 번에 넣습니다.
     *
     * @param reporters 제보한 사람과 그 사람의 제보 ID입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void placeReportAnswered(
            List<Recipient> reporters, UUID placeId, String placeName, PlaceReportAnswer answer) {
        String message =
                switch (answer) {
                    case FIXED -> placeName + " 정보를 고쳤어요.";
                    case CLOSED -> placeName + Texts.objectParticle(placeName) + " 폐업한 가게로 표시했어요.";
                    case KEPT -> placeName + " 정보는 지금 그대로 두기로 했어요.";
                };
        String title = answer == PlaceReportAnswer.KEPT ? "제보해 주신 정보를 확인했어요." : "제보해 주신 정보를 반영했어요.";
        insertAll(reporters.stream()
                .map(reporter -> new Notice(
                        reporter.accountId(),
                        NotificationType.SYSTEM_NOTICE,
                        title,
                        message + " 알려 주셔서 고마워요.",
                        PLACE_TARGET,
                        placeId.toString(),
                        "place-report:" + reporter.eventId()))
                .toList());
    }

    /** 관리자가 반영한 가게 정보 중 그 가게를 기록한 맛객에게도 알리는 것입니다(AdminPlaceReportController). */
    public enum RecordedPlaceChange {
        /** 폐업으로 표시함 */
        CLOSED,
        /** 주소를 고침(이전) */
        MOVED
    }

    /**
     * 기록한 가게가 폐업으로 표시됐거나 주소가 바뀌었다고 맛객들에게 알립니다. 맛객이 고칠 것은 없는 소식이고, 운영 안내라 알림 설정과
     * 관계없이 보냅니다. 알림을 누르면 그 가게 상세가 열립니다. 한 번의 처리(batchId, 처리한 제보 하나의 ID)마다 한 번만 만들고,
     * 여러 맛객이어도 한 번에 넣습니다.
     *
     * @param newAddress MOVED일 때 바뀐 주소이고, CLOSED면 null입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void recordedPlaceChanged(
            List<UUID> recipients,
            UUID placeId,
            String placeName,
            RecordedPlaceChange change,
            String newAddress,
            UUID batchId) {
        boolean closed = change == RecordedPlaceChange.CLOSED;
        String title = closed ? "기록하신 가게가 폐업으로 표시됐어요." : "기록하신 가게의 주소가 바뀌었어요.";
        String message = closed
                ? placeName + Texts.objectParticle(placeName) + " 폐업한 가게로 표시했어요. 지도·검색에서는 빠지고 내 기록에는 폐업 표시와 함께 남아요."
                : placeName + " 주소를 옮긴 곳으로 고쳤어요. 새 주소: " + newAddress;
        insertAll(recipients.stream()
                .map(recipient -> new Notice(
                        recipient,
                        NotificationType.SYSTEM_NOTICE,
                        title,
                        message,
                        PLACE_TARGET,
                        placeId.toString(),
                        "place-change:" + batchId + ":" + change))
                .toList());
    }

    /**
     * 받는 사람이 새 구독자 알림을 껐으면 만들지 않습니다. eventId(구독 회차 ID)로 같은 회차의 알림은 한 번만 만듭니다.
     *
     * @param subscriberName 알림 글의 주어("민지님", 가려진 맛객이면 ProfileQueries.HIDDEN_TASTER_NAME)입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void newSubscriber(UUID recipientId, UUID subscriberId, String subscriberName, UUID eventId) {
        if (!settings(recipientId).newSubscriber()) return;
        insert(
                recipientId,
                NotificationType.NEW_SUBSCRIBER,
                "새 구독자가 생겼어요.",
                subscriberName + "이 나를 구독했어요.",
                MY_SUBSCRIBERS_TARGET,
                subscriberId.toString(),
                eventId.toString());
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void markRead(UUID recipientId, UUID notificationId) {
        jdbc.update(
                """
                UPDATE user_notifications SET read_at = COALESCE(read_at, now())
                WHERE notification_id = ? AND recipient_account_id = ?
                  AND expires_at > now()
                """,
                notificationId,
                recipientId);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void markAllRead(UUID recipientId) {
        jdbc.update(
                """
                UPDATE user_notifications SET read_at = now()
                WHERE recipient_account_id = ? AND read_at IS NULL
                  AND expires_at > now()
                """,
                recipientId);
    }

    /**
     * 눌러서 이동할 대상(장소 상세·내 구독자)이 없는 안내성 알림만 읽음 처리합니다. 이동형 알림은 실제로 눌렀을 때 읽음이 됩니다.
     * 대상 종류와 ID는 늘 함께 있거나 함께 비어 있습니다(ck_user_notifications_target).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void markPassiveRead(UUID recipientId) {
        jdbc.update(
                """
                UPDATE user_notifications SET read_at = now()
                WHERE recipient_account_id = ? AND read_at IS NULL
                  AND expires_at > now() AND target_type IS NULL
                """,
                recipientId);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void delete(UUID recipientId, UUID notificationId) {
        jdbc.update(
                "DELETE FROM user_notifications WHERE notification_id = ? AND recipient_account_id = ?",
                notificationId,
                recipientId);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void deleteAll(UUID recipientId) {
        jdbc.update("DELETE FROM user_notifications WHERE recipient_account_id = ?", recipientId);
    }

    /**
     * 보관 기간이 지난 알림을 매일 새벽 한 번 지웁니다. 지우기 전에도 목록·안 읽은 수·읽음 처리는 expires_at으로 거르고, 같은 키의 새
     * 알림은 insert가 지난 행을 바꿔 씁니다.
     */
    @Scheduled(cron = "0 15 4 * * *", zone = KoreaTime.ZONE_NAME)
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void deleteExpired() {
        jdbc.update("DELETE FROM user_notifications WHERE expires_at <= now()");
    }

    /** 보관 기간(운영 설정 NOTIFICATION_KEEP_DAYS)입니다. 새로 만드는 알림부터 적용됩니다. */
    private int keepDays() {
        return settings.number(OperationSetting.NOTIFICATION_KEEP_DAYS);
    }

    /** 알림 한 건입니다. insert·insertAll이 같은 SQL로 넣습니다. */
    private record Notice(
            UUID recipientId,
            NotificationType type,
            String title,
            String message,
            String targetType,
            String targetId,
            String eventKey) {}

    private void insert(
            UUID recipientId,
            NotificationType type,
            String title,
            String message,
            String targetType,
            String targetId,
            String eventKey) {
        insertAll(List.of(new Notice(recipientId, type, title, message, targetType, targetId, eventKey)));
    }

    /** 여러 사람에게 가는 알림을 한 번에 보냅니다(batchUpdate). 키가 겹칠 때의 규칙은 ON_EVENT_CONFLICT입니다. */
    private void insertAll(List<Notice> notices) {
        if (notices.isEmpty()) return;
        int keepDays = keepDays();
        jdbc.batchUpdate(
                """
                INSERT INTO user_notifications (
                    recipient_account_id, notification_type, title, message, target_type, target_id, event_key, expires_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, now() + make_interval(days => ?))
                """
                        + ON_EVENT_CONFLICT,
                notices.stream()
                        .map(notice -> new Object[] {
                            notice.recipientId(),
                            notice.type().name(),
                            notice.title(),
                            notice.message(),
                            notice.targetType(),
                            notice.targetId(),
                            notice.eventKey(),
                            keepDays
                        })
                        .toList());
    }
}
