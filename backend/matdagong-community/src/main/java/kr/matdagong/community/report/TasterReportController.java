package kr.matdagong.community.report;

import static kr.matdagong.community.report.ReportModels.*;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.module.PlaceDirectory;
import kr.matdagong.common.module.PlaceDirectory.RecordedPlace;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 맛객 프로필·맛집 기록에서 맛객을 신고하고, 내가 신고한(확인 전) 맛객 목록을 알려 줍니다. */
@RestController
public class TasterReportController {
    private final TasterReportService reports;
    private final PlaceDirectory places;

    public TasterReportController(TasterReportService reports, PlaceDirectory places) {
        this.reports = reports;
        this.places = places;
    }

    /**
     * 접수하면 본문 없이 204로, 이미 확인 전인 신고가 있으면 409로 답합니다.
     * 맛집 기록에서 신고했으면(placeId) 그 장소에 신고당한 맛객의 공개 기록이 정말 있는지 장소 모듈에 물어(PlaceDirectory),
     * 확인되지 않으면 장소만 빼고 프로필에서 한 신고처럼 받습니다. 신고 창을 연 사이에 맛객이 기록을 지우거나 나만 보기로
     * 바꿔도 신고는 막지 않고, 운영팀에는 엉뚱한 장소가 남지 않게 하려는 것입니다(2026-12-11 사용자 결정).
     * 나만 보기 기록은 신고한 사람이 볼 수 없는 기록이라 없는 것으로 봅니다.
     * 장소 DB 조회는 알림(NotificationController.placeRegistered)처럼 커뮤니티 DB 트랜잭션에 들어가기 전에 여기서 끝냅니다.
     */
    @PostMapping("/api/v1/tasters/{tasterId}/reports")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID tasterId, @Valid @RequestBody ReportRequest request) {
        boolean hasPublicRecord = request.placeId() != null
                && places.ownRecord(tasterId, request.placeId().toString())
                        .filter(RecordedPlace::publicRecord)
                        .isPresent();
        ReportRequest checked = hasPublicRecord ? request : new ReportRequest(request.reason(), request.memo(), null);
        reports.report(AuthenticatedAccount.id(jwt), tasterId, checked);
    }

    @GetMapping("/api/v1/users/me/taster-reports")
    public List<String> myReportedTasters(@AuthenticationPrincipal Jwt jwt) {
        return reports.myPendingTargets(AuthenticatedAccount.id(jwt));
    }
}
