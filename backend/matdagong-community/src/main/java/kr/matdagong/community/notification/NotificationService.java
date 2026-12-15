package kr.matdagong.community.notification;

import static kr.matdagong.community.notification.NotificationModels.*;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.common.text.Texts;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileQueries;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 알림 스냅샷과 사용자별 읽음·삭제 상태를 관리합니다.
 * 알림은 서버 이벤트(기록 저장·공개, 구독 신청, 신고 누적 가림)에서만 만듭니다.
 * 받는 사람이 끈 종류(구독 맛객 새 기록·새 구독자)는 만들지 않습니다(user_notification_settings, 행이 없으면 기본값).
 */
@Service
public class NotificationService {
    /** 설정 행이 없는 계정의 값입니다. user_notification_settings 칼럼 기본값(V35)과 같게 둡니다. */
    private static final NotificationSettings DEFAULT_SETTINGS = new NotificationSettings(true, true, false);
    // 알림을 눌렀을 때 이동할 대상 종류(target_type)입니다. 화면(models/community.ts UserNotification.targetType)이 이 값으로
    // 장소 상세·내 구독자 화면을 열고, DB ck_user_notifications_target_type도 같은 값만 받습니다.
    private static final String PLACE_TARGET = "PLACE";
    private static final String MY_SUBSCRIBERS_TARGET = "MY_SUBSCRIBERS";
    /** 기록한 맛객의 프로필을 찾지 못했을 때 구독자 알림에 쓰는 이름입니다. */
    private static final String UNKNOWN_TASTER_NAME = "맛객";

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

    public NotificationService(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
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
     * 보관 기간이 지난 알림은 조건으로 빼고 보여 줍니다. 실제 삭제는 매일 정리 작업과 알림을 만들 때 합니다.
     * 목록에 개수 제한이 없어 안 읽은 수는 받은 목록에서 셉니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public NotificationFeed list(UUID recipientId) {
        List<NotificationView> items = jdbc.query(
                """
                SELECT %s FROM user_notifications
                WHERE recipient_account_id = ? AND expires_at > now()
                ORDER BY created_at DESC, notification_id DESC
                """
                        .formatted(NOTIFICATION_COLUMNS),
                NOTIFICATION_MAPPER,
                recipientId);
        int unreadCount =
                (int) items.stream().filter(item -> item.readAt() == null).count();
        return new NotificationFeed(items, unreadCount);
    }

    /** 보관 기간이 지나지 않은 안 읽은 알림 수입니다. list의 unreadCount와 같은 기준입니다. */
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
     * restaurant_records.first_published_at으로 정해 기록마다 한 번만 부르고, 여기서도 기록 ID 키로 한 번 더 막습니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void recordPublished(UUID authorId, RecordEvent record) {
        String placeName = record.placeName().trim();
        String tasterName = ProfileQueries.nickname(jdbc, authorId).orElse(UNKNOWN_TASTER_NAME);
        for (UUID subscriberId : subscribersToNotify(authorId)) {
            insert(
                    subscriberId,
                    NotificationType.TASTER_NEW_PLACE,
                    "구독 중인 맛객이 새 기록을 남겼어요.",
                    tasterName + " 맛객이 " + placeName + Texts.objectParticle(placeName) + " 등록했어요.",
                    PLACE_TARGET,
                    record.placeId(),
                    "record-published:" + record.recordId() + ":" + subscriberId);
        }
    }

    /**
     * 신고가 쌓여 자동으로 가려졌다고 본인에게 알립니다. 운영 안내라 알림 설정과 관계없이 보내고,
     * eventKey(가린 시각)로 같은 가림의 알림은 한 번만 만듭니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void hiddenByReports(UUID recipientId, String eventKey) {
        deleteExpired();
        insert(
                recipientId,
                NotificationType.SYSTEM_NOTICE,
                "신고가 쌓여 내 프로필이 임시로 가려졌어요.",
                "다른 맛객에게 내 프로필과 기록이 보이지 않고, 새 기록을 남길 수 없어요. 운영팀이 확인한 뒤 다시 알려 드릴게요.",
                null,
                null,
                eventKey);
    }

    /**
     * 받는 사람이 새 구독자 알림을 껐으면 만들지 않습니다. eventId(구독 회차 ID)로 같은 회차의 알림은 한 번만 만듭니다.
     *
     * @param subscriberName 알림 글의 주어("민지님", 가려진 맛객이면 ProfileQueries.HIDDEN_TASTER_NAME)입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void newSubscriber(UUID recipientId, UUID subscriberId, String subscriberName, UUID eventId) {
        deleteExpired();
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

    /** 보관 기간이 지난 알림은 매일 새벽 정리하고, 새 알림을 만들 때도 한 번 더 정리합니다. */
    @Scheduled(cron = "0 15 4 * * *", zone = "Asia/Seoul")
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void deleteExpired() {
        jdbc.update("DELETE FROM user_notifications WHERE expires_at <= now()");
    }

    /**
     * 이 맛객을 구독 중이고, 구독 맛객 새 기록 알림을 끄지 않은 사용자입니다. 알림을 만드는 쓰기 중에 만료 정리
     * (SubscriptionService.expireEndedSubscriptions)를 따로 돌리지 않도록, 끝난 유료 회차는 end_dt로 직접 거릅니다.
     * 다만 종료일이 지났어도 자동 연장(auto_renew)이거나 끝나면 무료로 이어 가기(free_after_end)를 고른 구독은 만료 정리 때 이어지므로
     * (다음 회차 · 무료 구독) 아직 정리 전이어도 구독 중으로 보고 알립니다. 해지한 무료 구독(subscription_st INACTIVE)과
     * 취소된 회차(period_st CANCELED)는 위 조건에서 빠지고, 해지 예약만 한 유료 구독은 종료일까지만 받습니다.
     */
    private List<UUID> subscribersToNotify(UUID tasterId) {
        return jdbc.query(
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
                """,
                (rs, row) -> rs.getObject(1, UUID.class),
                tasterId);
    }

    /** 같은 받는 사람·이벤트 키의 알림이 이미 있으면 새로 만들지 않습니다(uk_user_notifications_recipient_event). */
    private void insert(
            UUID recipientId,
            NotificationType type,
            String title,
            String message,
            String targetType,
            String targetId,
            String eventKey) {
        jdbc.update(
                """
                INSERT INTO user_notifications (
                    recipient_account_id, notification_type, title, message, target_type, target_id, event_key
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (recipient_account_id, event_key) WHERE event_key IS NOT NULL DO NOTHING
                """,
                recipientId,
                type.name(),
                title,
                message,
                targetType,
                targetId,
                eventKey);
    }
}
