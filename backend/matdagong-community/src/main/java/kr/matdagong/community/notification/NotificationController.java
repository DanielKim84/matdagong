package kr.matdagong.community.notification;

import static kr.matdagong.community.notification.NotificationModels.*;

import jakarta.validation.Valid;
import java.util.UUID;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 로그인한 사용자의 저장된 알림과 읽음·삭제 동작을 제공합니다. */
@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {
    private final NotificationService service;

    public NotificationController(NotificationService service) {
        this.service = service;
    }

    @GetMapping("/settings")
    public NotificationSettings settings(@AuthenticationPrincipal Jwt jwt) {
        return service.settings(AuthenticatedAccount.id(jwt));
    }

    @PutMapping("/settings")
    public NotificationSettings updateSettings(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody NotificationSettings request) {
        return service.updateSettings(AuthenticatedAccount.id(jwt), request);
    }

    @GetMapping
    public NotificationFeed list(@AuthenticationPrincipal Jwt jwt) {
        return service.list(AuthenticatedAccount.id(jwt));
    }

    /** 알림함 밖에서 종 아이콘 점만 갱신할 때 씁니다(화면 app/useNotifications). 목록은 알림함을 열 때만 받습니다. */
    @GetMapping("/unread-count")
    public UnreadCount unreadCount(@AuthenticationPrincipal Jwt jwt) {
        return service.unreadCount(AuthenticatedAccount.id(jwt));
    }

    @PutMapping("/{notificationId}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID notificationId) {
        service.markRead(AuthenticatedAccount.id(jwt), notificationId);
    }

    @PutMapping("/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markAllRead(@AuthenticationPrincipal Jwt jwt) {
        service.markAllRead(AuthenticatedAccount.id(jwt));
    }

    @PutMapping("/read-passive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markPassiveRead(@AuthenticationPrincipal Jwt jwt) {
        service.markPassiveRead(AuthenticatedAccount.id(jwt));
    }

    @DeleteMapping("/{notificationId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID notificationId) {
        service.delete(AuthenticatedAccount.id(jwt), notificationId);
    }

    @DeleteMapping("/all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAll(@AuthenticationPrincipal Jwt jwt) {
        service.deleteAll(AuthenticatedAccount.id(jwt));
    }
}
