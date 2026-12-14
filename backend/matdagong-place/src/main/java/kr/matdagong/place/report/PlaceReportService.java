package kr.matdagong.place.report;

import static kr.matdagong.place.report.PlaceReportModels.*;

import java.util.UUID;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 맛집 기본 정보 오류·폐업 제보를 저장합니다. 없는 장소는 받지 않고, 확인 전인 같은 제보(같은 사람·장소·이유)는
 * 새로 만들지 않습니다. 그때 새 설명을 적었으면 설명만 새것으로 바꿉니다("기타"처럼 내용이 달라질 수 있어, 2026-12-11 사용자 결정).
 */
@Service
public class PlaceReportService {
    private final JdbcTemplate jdbc;

    public PlaceReportService(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public PlaceReportResponse report(UUID accountId, String placeIdValue, PlaceReportRequest request) {
        UUID placeId = PlaceIdentifiers.existingOrNull(jdbc, placeIdValue);
        if (placeId == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "맛집 정보를 찾을 수 없어요.");
        }
        String memo = request.memo() == null ? "" : request.memo().trim();
        // 설명은 "기타"만 필수입니다. 화면 PlaceReportScreen도 같은 규칙으로 제보하기 버튼을 켭니다.
        if (request.reason() == PlaceReportReason.OTHER && memo.isEmpty()) {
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
                request.reason().name(),
                memo);
        boolean duplicate = !Boolean.TRUE.equals(inserted);
        return new PlaceReportResponse(duplicate, duplicate && !memo.isEmpty());
    }
}
