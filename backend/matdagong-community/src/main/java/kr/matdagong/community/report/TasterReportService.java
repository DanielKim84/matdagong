package kr.matdagong.community.report;

import static kr.matdagong.community.report.ReportModels.*;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileQueries;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** 맛객 신고를 받고, 남은 신고가 기준에 닿으면 관리자 확인 목록에 올리거나 자동으로 가립니다(ReportThresholds). */
@Service
public class TasterReportService {
    static final String ALREADY_REPORTED = "이미 신고한 맛객이에요. 운영팀이 확인하고 있어요.";

    private final JdbcTemplate jdbc;
    private final ReportThresholds thresholds;

    public TasterReportService(@CommunityDatabase JdbcTemplate jdbc, ReportThresholds thresholds) {
        this.jdbc = jdbc;
        this.thresholds = thresholds;
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void report(UUID reporterId, UUID targetId, ReportRequest request) {
        if (reporterId.equals(targetId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "내 프로필은 신고할 수 없어요.");
        }
        // 운영팀이 무엇이 문제인지 확인할 수 있도록 어떤 이유든 설명을 꼭 받습니다(DB도 ck_taster_reports_memo로 막음).
        if (request.memo().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "어떤 점이 문제인지 적어 주세요.");
        }
        if (!ProfileQueries.exists(jdbc, reporterId)) throw ApiErrors.profileRequired();
        // 같은 맛객에게 신고가 동시에 들어와도 기준 확인이 한 번씩 차례로 되도록 신고당한 프로필을 잠급니다.
        if (!ProfileQueries.lock(jdbc, targetId))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "맛객 정보를 찾을 수 없어요.");

        // 확인 전 신고가 이미 있으면 uk_taster_reports_pending 때문에 아무것도 넣지 않습니다(0건).
        int created = jdbc.update(
                """
                INSERT INTO taster_reports (report_id, target_account_id, reporter_account_id, reason, memo, place_id)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (reporter_account_id, target_account_id) WHERE status = 'PENDING' DO NOTHING
                """,
                UUID.randomUUID(),
                targetId,
                reporterId,
                request.reason().name(),
                request.memo(),
                request.placeId());
        if (created == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, ALREADY_REPORTED);
        thresholds.apply(targetId, true);
    }

    /** 내가 신고했고 아직 확인 전인 맛객 ID입니다. 화면은 이 맛객의 신고 버튼을 막습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<String> myPendingTargets(UUID reporterId) {
        return jdbc.queryForList(
                "SELECT target_account_id::text FROM taster_reports WHERE reporter_account_id = ? AND status = 'PENDING'",
                String.class,
                reporterId);
    }

    /**
     * 지금 다른 사람에게 가려진 맛객 ID입니다(신고로 자동 가림 + 관리자가 막음, ProfileQueries.hiddenFromOthers와 같은 조건). 장소
     * 모듈이 이 맛객의 기록·사진을 빼고 보여 줍니다(TasterDirectory).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Set<UUID> hiddenTasters() {
        return Set.copyOf(jdbc.queryForList(
                "SELECT account_id FROM taster_moderations WHERE hidden_at IS NOT NULL OR blocked_at IS NOT NULL",
                UUID.class));
    }
}
