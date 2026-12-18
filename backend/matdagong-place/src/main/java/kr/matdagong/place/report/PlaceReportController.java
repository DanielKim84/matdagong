package kr.matdagong.place.report;

import static kr.matdagong.place.report.PlaceReportModels.*;

import jakarta.validation.Valid;
import kr.matdagong.common.module.RecordNotifier;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.place.report.PlaceReportService.MenuReport;
import kr.matdagong.place.report.PlaceReportService.ReportResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 맛집 상세의 "가게 정보 제보"를 받습니다. 기본 정보 제보는 다공 관리자 "가게 제보"(PlaceReportModeration)가 처리하고, 메뉴·가격
 * 제보는 장소 DB 트랜잭션이 끝난 뒤 여기서 그 기록의 맛객에게 알립니다(커뮤니티 모듈 RecordNotifier). 알림을 만들지 못해도 제보는
 * 받은 것으로 돌려줍니다(PlaceRecordController와 같은 방식).
 */
@RestController
@RequestMapping("/api/v1/places/{placeId}/reports")
public class PlaceReportController {
    private static final Logger log = LoggerFactory.getLogger(PlaceReportController.class);

    private final PlaceReportService reports;
    private final RecordNotifier notifier;

    public PlaceReportController(PlaceReportService reports, RecordNotifier notifier) {
        this.reports = reports;
        this.notifier = notifier;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PlaceReportResponse report(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String placeId,
            @Valid @RequestBody PlaceReportRequest request) {
        ReportResult result = reports.report(AuthenticatedAccount.id(jwt), placeId, request);
        MenuReport menu = result.menuReport();
        if (menu != null) {
            try {
                notifier.menuReported(menu.authorId(), menu.record(), menu.kind(), menu.editedKey());
            } catch (RuntimeException failure) {
                log.warn("메뉴·가격 제보 알림을 만들지 못했어요.", failure);
            }
        }
        return result.response();
    }
}
