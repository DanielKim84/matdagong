package kr.matdagong.community.notification;

import static kr.matdagong.community.notification.NotificationModels.*;

import jakarta.validation.Valid;
import java.time.ZoneId;
import java.util.UUID;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.common.time.KoreaTime;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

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

    /**
     * 알림함 한 묶음입니다. cursor는 앞 묶음의 nextCursor(첫 묶음은 비움), zone은 기기 시간대(IANA 이름, 예: Asia/Seoul)로 날마다 수를
     * 나눌 때 씁니다. zone이 비었으면 한국 시간입니다. 모르는 시간대나 형식이 틀린 cursor는 400입니다.
     */
    @GetMapping
    public NotificationFeed list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String zone) {
        return service.list(AuthenticatedAccount.id(jwt), cursor, zoneOf(zone));
    }

    /**
     * 시간대 이름을 읽습니다. "+09:00" 같은 시차 글자는 PostgreSQL AT TIME ZONE이 부호를 반대로 읽으므로 받지 않고, 지역 이름
     * (ZoneId.getAvailableZoneIds)만 받습니다.
     */
    static ZoneId zoneOf(String zone) {
        if (zone == null || zone.isBlank()) return KoreaTime.ZONE;
        if (!ZoneId.getAvailableZoneIds().contains(zone)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "시간대를 확인해 주세요.");
        }
        return ZoneId.of(zone);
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
