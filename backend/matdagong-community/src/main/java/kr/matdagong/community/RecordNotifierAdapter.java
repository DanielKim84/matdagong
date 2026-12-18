package kr.matdagong.community;

import java.util.UUID;
import kr.matdagong.common.module.RecordNotifier;
import kr.matdagong.community.notification.NotificationService;
import org.springframework.stereotype.Component;

/** 장소 모듈이 알리는 기록 소식(RecordNotifier)을 알림으로 만듭니다. */
@Component
class RecordNotifierAdapter implements RecordNotifier {
    private final NotificationService notifications;

    RecordNotifierAdapter(NotificationService notifications) {
        this.notifications = notifications;
    }

    @Override
    public void recordCreated(UUID authorId, RecordEvent record) {
        notifications.recordCreated(authorId, record);
    }

    @Override
    public void recordPublished(UUID authorId, RecordEvent record) {
        notifications.recordPublished(authorId, record);
    }

    @Override
    public void menuReported(UUID authorId, RecordEvent record, MenuReportKind kind, String editedKey) {
        notifications.menuReported(authorId, record, kind, editedKey);
    }
}
