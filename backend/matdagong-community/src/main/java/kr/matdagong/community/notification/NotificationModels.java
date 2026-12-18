package kr.matdagong.community.notification;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** 사용자 알림함 API의 요청과 응답 모델입니다. */
public final class NotificationModels {
    private NotificationModels() {}

    /**
     * 알림 종류입니다. DB의 notification_type 값과 같습니다. SYSTEM_NOTICE는 알림 설정과 관계없이 보내는 운영 안내입니다(신고로 가려짐·풀림,
     * 이의 신청·태그 제안·가게 제보 처리 결과, 메뉴·가격 제보, 기록한 가게의 폐업·이전).
     */
    public enum NotificationType {
        PLACE_RECORD_CREATED,
        TASTER_NEW_PLACE,
        NEW_SUBSCRIBER,
        SYSTEM_NOTICE
    }

    /** targetType·targetId는 알림을 눌렀을 때 이동할 대상(PLACE·MY_SUBSCRIBERS)입니다. 안내성 알림은 비어 있습니다. */
    public record NotificationView(
            UUID notificationId,
            NotificationType notificationType,
            String title,
            String message,
            String targetType,
            String targetId,
            Instant createdAt,
            Instant readAt) {}

    /**
     * 알림함 한 묶음입니다(NotificationService.list). 아래 수는 받은 묶음이 아니라 보관 기간 안 알림 전체 기준입니다.
     *
     * @param nextCursor 다음 묶음 요청의 cursor. 더 없으면 null입니다.
     * @param totalCount 전체 알림 수(화면 "모두 지우기"·빈 알림함 안내)
     * @param dayCounts 요청한 시간대의 날마다 알림 수(최근 날부터). 화면 날짜 띠의 "N개"와 "지난 알림 N개"가 이 수를 더합니다.
     */
    public record NotificationFeed(
            List<NotificationView> items,
            String nextCursor,
            int unreadCount,
            int totalCount,
            List<DayCount> dayCounts) {}

    /** 하루(요청한 시간대의 날짜, "2026-12-18")의 알림 수입니다. */
    public record DayCount(LocalDate day, int count) {}

    /** 알림함을 열지 않았을 때 1분마다·창으로 돌아올 때 화면이 읽는 안 읽은 수입니다(종 아이콘 점). 목록 전체를 받지 않게 따로 둡니다. */
    public record UnreadCount(int unreadCount) {}

    /**
     * 알림 수신 설정입니다. 구독 맛객의 새 기록(TASTER_NEW_PLACE)·새 구독자(NEW_SUBSCRIBER) 알림과 소식·이벤트 수신 동의를 켜고 끕니다.
     * 본인 맛집 등록 완료 알림은 설정과 관계없이 보냅니다.
     */
    public record NotificationSettings(
            @NotNull(message = "구독 맛객 새 기록 알림 설정을 확인해 주세요.") Boolean tasterNewPlace,
            @NotNull(message = "새 구독자 알림 설정을 확인해 주세요.") Boolean newSubscriber,
            @NotNull(message = "소식·이벤트 알림 설정을 확인해 주세요.") Boolean serviceNews) {}
}
