package kr.matdagong.place.report;

import static kr.matdagong.place.report.PlaceReportModels.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.module.RecordNotifier.MenuReportKind;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 맛집 정보 제보를 저장합니다. 없는 장소는 받지 않습니다.
 *
 * <ul>
 *   <li>기본 정보(폐업·이전·이름·주소·전화·위치·기타)는 관리자가 확인합니다(RECEIVED). 확인 전인 같은 제보(같은 사람·장소·이유)는
 *       새로 만들지 않고, 그때 새 설명을 적었으면 설명만 새것으로 바꿉니다("기타"처럼 내용이 달라질 수 있어, 2026-12-11 사용자 결정).
 *   <li>메뉴·가격은 맛객 본인의 기록이라 관리자를 거치지 않고 그 맛객에게 알립니다(FORWARDED, 2026-12-18 사용자 결정). 맛객이
 *       기록을 고치기 전까지는 같은 사람이 같은 기록을 같은 이유로 거듭 제보해도 한 건으로 보고, 고친 뒤의 제보는 새로 받아 다시
 *       알립니다(place_reports.record_edited_at). 알림은 컨트롤러가 트랜잭션 뒤에 보냅니다(MenuReport).
 * </ul>
 */
@Service
public class PlaceReportService {
    private final JdbcTemplate jdbc;

    public PlaceReportService(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 제보 결과입니다. menuReport는 새로 받은 메뉴·가격 제보일 때만 있고, 컨트롤러가 그 맛객에게 알립니다. */
    public record ReportResult(PlaceReportResponse response, MenuReport menuReport) {}

    /** 맛객에게 보낼 메뉴·가격 제보입니다. editedKey는 그 기록을 마지막으로 고친 때(같은 알림을 고치기 전까지 한 번만 만드는 키)입니다. */
    public record MenuReport(UUID authorId, RecordEvent record, MenuReportKind kind, String editedKey) {}

    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public ReportResult report(UUID accountId, String placeIdValue, PlaceReportRequest request) {
        UUID placeId = PlaceIdentifiers.existingOrNull(jdbc, placeIdValue);
        if (placeId == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "맛집 정보를 찾을 수 없어요.");
        }
        String memo = request.memo() == null ? "" : request.memo().trim();
        return request.reason().isMenuReport()
                ? menuReport(accountId, placeId, request, memo)
                : new ReportResult(placeReport(accountId, placeId, request.reason(), memo), null);
    }

    private PlaceReportResponse placeReport(UUID accountId, UUID placeId, PlaceReportReason reason, String memo) {
        // 설명은 "기타"만 필수입니다. 화면 PlaceReportScreen도 같은 규칙으로 제보하기 버튼을 켭니다.
        if (reason == PlaceReportReason.OTHER && memo.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "어떤 정보가 다른지 적어 주세요.");
        }
        // 확인 전인 같은 제보가 있으면(부분 유일 색인) 새 행을 넣지 않고, 새 설명이 있을 때만 설명을 바꿉니다.
        // xmax = 0이면 새로 넣은 행입니다(PostgreSQL에서 UPDATE된 행은 xmax가 0이 아님).
        Boolean inserted = jdbc.queryForObject(
                """
                INSERT INTO place_reports (report_id, place_id, account_id, reason, memo)
                VALUES (?, ?, ?, ?, NULLIF(?, ''))
                ON CONFLICT (account_id, place_id, reason) WHERE status = 'RECEIVED'
                DO UPDATE SET memo = COALESCE(EXCLUDED.memo, place_reports.memo)
                RETURNING xmax = 0
                """,
                Boolean.class,
                UUID.randomUUID(),
                placeId,
                accountId,
                reason.name(),
                memo);
        boolean duplicate = !Boolean.TRUE.equals(inserted);
        return new PlaceReportResponse(duplicate, duplicate && !memo.isEmpty());
    }

    /**
     * 메뉴·가격 제보는 이 가게의 공개 기록이고 대표 메뉴가 있어야 받습니다(화면도 대표 메뉴가 보일 때만 이 이유를 보여 줌). 내 기록은
     * 직접 고치면 되므로 받지 않습니다. 설명은 제보 행에만 남기고 맛객에게 보내지 않습니다.
     *
     * <p>같은 제보인지는 (제보한 사람, 기록, 이유, 그 기록을 마지막으로 고친 때)로 봅니다(uk_place_reports_forwarded). 맛객이 기록을
     * 고치면 고친 때가 달라져 새 제보로 받고, 같은 값으로 만든 알림 키(editedKey)도 달라져 맛객에게 다시 알립니다. 여러 사람이
     * 제보해도 알림은 고치기 전까지 종류마다 한 번입니다(NotificationService.menuReported).
     */
    private ReportResult menuReport(UUID accountId, UUID placeId, PlaceReportRequest request, String memo) {
        if (request.tasterId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "어느 맛객의 메뉴인지 알 수 없어요.");
        }
        List<MenuTarget> targets = jdbc.query(
                """
                SELECT r.record_id, p.place_name, COALESCE(r.edited_at, r.reg_dt) AS edited_at
                FROM restaurant_records r
                JOIN restaurant_places p ON p.place_id = r.place_id
                WHERE r.account_id = ? AND r.place_id = ? AND r.visibility = 'PUBLIC'
                  AND EXISTS (SELECT 1 FROM restaurant_record_menus m WHERE m.record_id = r.record_id)
                """,
                (rs, row) -> new MenuTarget(
                        rs.getObject("record_id", UUID.class),
                        rs.getString("place_name"),
                        rs.getObject("edited_at", OffsetDateTime.class)),
                request.tasterId(),
                placeId);
        if (targets.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "제보할 대표 메뉴를 찾을 수 없어요.");
        }
        MenuTarget target = targets.get(0);
        if (request.tasterId().equals(accountId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "내 기록은 직접 고쳐 주세요.");
        }
        Boolean inserted = jdbc.queryForObject(
                """
                INSERT INTO place_reports (report_id, place_id, account_id, reason, memo, record_id, record_edited_at, status)
                VALUES (?, ?, ?, ?, NULLIF(?, ''), ?, ?, 'FORWARDED')
                ON CONFLICT (account_id, record_id, reason, record_edited_at) WHERE status = 'FORWARDED'
                DO UPDATE SET memo = COALESCE(EXCLUDED.memo, place_reports.memo)
                RETURNING xmax = 0
                """,
                Boolean.class,
                UUID.randomUUID(),
                placeId,
                accountId,
                request.reason().name(),
                memo,
                target.recordId(),
                target.editedAt());
        boolean duplicate = !Boolean.TRUE.equals(inserted);
        PlaceReportResponse response = new PlaceReportResponse(duplicate, duplicate && !memo.isEmpty());
        if (duplicate) return new ReportResult(response, null);
        MenuReport notice = new MenuReport(
                request.tasterId(),
                new RecordEvent(target.recordId(), placeId.toString(), target.placeName()),
                MenuReportKind.valueOf(request.reason().name()),
                Long.toString(target.editedAt().toInstant().toEpochMilli()));
        return new ReportResult(response, notice);
    }

    /** editedAt은 그 기록을 마지막으로 고친 때(고친 적 없으면 처음 남긴 때)이고, 제보 행에 그대로 남겨 같은 제보인지 가릅니다. */
    private record MenuTarget(UUID recordId, String placeName, OffsetDateTime editedAt) {}
}
