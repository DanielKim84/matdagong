package kr.matdagong.api.admin;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.common.text.Texts;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.notification.NotificationService.PlaceReportAnswer;
import kr.matdagong.community.notification.NotificationService.RecordedPlaceChange;
import kr.matdagong.place.admin.PlaceReportModeration;
import kr.matdagong.place.admin.PlaceReportModeration.HandledReports;
import kr.matdagong.place.admin.PlaceReportModeration.PlaceEdit;
import kr.matdagong.place.admin.PlaceReportModeration.PlaceReportDetail;
import kr.matdagong.place.admin.PlaceReportModeration.ReceivedReport;
import kr.matdagong.place.admin.PlaceReportModeration.ReportOwner;
import kr.matdagong.place.admin.PlaceReportModeration.ReportResult;
import kr.matdagong.place.admin.PlaceReportModeration.ReportedPlace;
import kr.matdagong.place.kakao.KakaoAddressLookup;
import kr.matdagong.place.kakao.KakaoAddressLookup.FoundAddress;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다공 관리자 "가게 제보" 화면입니다. 제보·가게는 장소 DB에, 제보한 사람의 닉네임과 처리 알림은 커뮤니티 DB에 있어 두 모듈 밖인
 * 이곳에서 합칩니다. 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 */
@RestController
public class AdminPlaceReportController {
    private final PlaceReportModeration reports;
    private final KakaoAddressLookup addresses;
    private final ProfilePhotoModeration profiles;
    private final NotificationService notifications;

    public AdminPlaceReportController(
            PlaceReportModeration reports,
            KakaoAddressLookup addresses,
            ProfilePhotoModeration profiles,
            NotificationService notifications) {
        this.reports = reports;
        this.addresses = addresses;
        this.profiles = profiles;
        this.notifications = notifications;
    }

    /** status=RECEIVED는 접수(먼저 제보받은 가게부터), APPLIED·REJECTED는 처리한 제보(최근 순서, q로 가게 이름 찾기)입니다. */
    @GetMapping("/api/v1/admin/place-reports")
    public AdminPage<ReportedPlace> placeReports(
            @RequestParam(defaultValue = "RECEIVED") Status status,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String q) {
        Map<String, Integer> counts = Map.of(
                Status.RECEIVED.name(), reports.countOpen(),
                Status.APPLIED.name(), reports.countHandled(ReportResult.APPLIED, q),
                Status.REJECTED.name(), reports.countHandled(ReportResult.REJECTED, q));
        if (status == Status.RECEIVED) {
            return AdminPage.of(
                    reports.open(ListCursor.parseOr(cursor, ListCursor.OLDEST), AdminPage.PAGE_SIZE + 1),
                    row -> new ListCursor(row.requestedAt(), row.placeId()),
                    counts);
        }
        return AdminPage.of(
                reports.handled(
                        ReportResult.valueOf(status.name()),
                        ListCursor.parseOr(cursor, ListCursor.NEWEST),
                        q,
                        AdminPage.PAGE_SIZE + 1),
                row -> new ListCursor(row.handledAt(), row.placeId()),
                counts);
    }

    /** 오른쪽 칸입니다. 받은 제보에 제보한 사람의 닉네임을 붙입니다. */
    @GetMapping("/api/v1/admin/place-reports/{placeId}")
    public PlaceReportDetail placeReport(@PathVariable UUID placeId) {
        PlaceReportDetail detail = reports.detail(placeId);
        Map<UUID, String> names = profiles.nicknames(detail.reports().stream()
                .map(ReceivedReport::accountId)
                .distinct()
                .toList());
        return detail.withReports(detail.reports().stream()
                .map(report -> report.withReporterName(names.get(report.accountId())))
                .toList());
    }

    /**
     * action=APPLY는 고친 내용 반영(이름·주소·전화번호), CLOSE는 폐업으로 표시, REJECT는 반영 안 함입니다. 주소를 바꿨으면
     * 트랜잭션 전에 카카오에서 그 주소의 위치를 찾습니다. 처리한 뒤 제보한 사람마다 처리 알림을 보내고, 폐업으로 표시했거나 주소를
     * 바꿨으면(이전) 그 가게를 기록한 맛객에게도 알립니다(이름·전화번호만 고친 것은 알리지 않음).
     */
    @PostMapping("/api/v1/admin/place-reports/{placeId}/decision")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void decide(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID placeId, @Valid @RequestBody PlaceDecision request) {
        UUID adminId = AuthenticatedAccount.id(jwt);
        String address = Texts.blankToNull(request.address());
        FoundAddress found = request.action() == Action.APPLY
                        && address != null
                        && !Objects.equals(address.strip(), reports.addressOf(placeId))
                ? addresses.find(address.strip())
                : null;
        HandledReports handled =
                switch (request.action()) {
                    case APPLY -> reports.apply(
                            placeId, new PlaceEdit(request.name(), request.address(), request.phone()), found, adminId);
                    case CLOSE -> reports.close(placeId, adminId);
                    case REJECT -> reports.reject(placeId, adminId);
                };
        PlaceReportAnswer answer =
                switch (request.action()) {
                    case APPLY -> PlaceReportAnswer.FIXED;
                    case CLOSE -> PlaceReportAnswer.CLOSED;
                    case REJECT -> PlaceReportAnswer.KEPT;
                };
        for (ReportOwner owner : handled.owners()) {
            notifications.placeReportAnswered(
                    owner.accountId(), owner.reportId(), handled.placeId(), handled.placeName(), answer);
        }
        RecordedPlaceChange change = request.action() == Action.CLOSE
                ? RecordedPlaceChange.CLOSED
                : found != null ? RecordedPlaceChange.MOVED : null;
        if (change == null) return;
        UUID batchId = handled.owners().getFirst().reportId();
        for (UUID taster : handled.tasters()) {
            notifications.recordedPlaceChanged(
                    taster,
                    handled.placeId(),
                    handled.placeName(),
                    change,
                    found == null ? null : found.address(),
                    batchId);
        }
    }

    /** 처리 끝 목록에서 잘못 누른 폐업 표시를 되돌립니다. */
    @PostMapping("/api/v1/admin/place-reports/{placeId}/reopen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reopen(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID placeId) {
        reports.reopen(placeId, AuthenticatedAccount.id(jwt));
    }

    /** 목록 칩입니다. DB place_reports.status 값과 같습니다. */
    public enum Status {
        RECEIVED,
        APPLIED,
        REJECTED
    }

    public enum Action {
        APPLY,
        CLOSE,
        REJECT
    }

    /** 글자 수 한도는 DB restaurant_places 칼럼(place_name 120, address 300, provider_phone 40)과 같습니다. */
    public record PlaceDecision(
            @NotNull(message = "처리 방법을 골라 주세요.") Action action,
            @Size(max = 120, message = "가게 이름은 120자까지 쓸 수 있어요.") String name,
            @Size(max = 300, message = "주소는 300자까지 쓸 수 있어요.") String address,
            @Size(max = 40, message = "전화번호는 40자까지 쓸 수 있어요.") String phone) {}
}
