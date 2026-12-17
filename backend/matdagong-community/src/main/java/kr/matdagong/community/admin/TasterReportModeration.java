package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.ReportModerationModels.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.ReportModels.ReportReason;
import kr.matdagong.community.report.ReportThresholds;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "맛객 신고" 화면입니다. 확인할 것은 관리자 확인 목록에 오른 맛객(신고 3명 이상 또는 불법·음란 사진 신고, 먼저 오른
 * 순서)이고, 처리 끝은 이 화면에서 한 번에 처리한 신고 묶음(최근 처리 순서)입니다. 처리는 두 가지입니다.
 * <ul>
 *   <li>신고 맞음(KEEP): 확인 전 신고를 남겨 계속 셉니다. 5명 이상이면 계속 가려집니다.
 *   <li>문제 없음(CLEAR): 확인 전 신고를 지웁니다. 남은 신고가 5명 아래면 가림이 저절로 풀립니다.
 * </ul>
 * 셈법은 신고 받기와 같은 ReportThresholds 하나입니다(2026-12-16 사용자 결정).
 */
@Service
public class TasterReportModeration {
    private static final RowMapper<ReportedTaster> OPEN_MAPPER = (rs, row) -> {
        UUID accountId = rs.getObject("account_id", UUID.class);
        return new ReportedTaster(
                accountId,
                rs.getString("nickname"),
                ProfileQueries.avatarUrl(rs, accountId),
                rs.getInt("reporters"),
                reasonCounts(rs, "reasons"),
                rs.getObject("hidden_at") != null,
                rs.getBoolean("appeal_pending"),
                JdbcTimes.instant(rs, "review_requested_at"));
    };

    private static final RowMapper<ReportDecisionRow> DONE_MAPPER = (rs, row) -> {
        UUID accountId = rs.getObject("target_account_id", UUID.class);
        return new ReportDecisionRow(
                accountId,
                rs.getString("nickname"),
                ProfileQueries.avatarUrl(rs, accountId),
                ReportDecision.fromStatus(rs.getString("status")),
                rs.getInt("reporters"),
                reasonCounts(rs, "reasons"),
                rs.getObject("handled_by", UUID.class),
                JdbcTimes.instant(rs, "handled_at"));
    };

    /** 처리 끝 묶음입니다. 한 번의 처리로 바꾼 신고는 처리 시각(트랜잭션 시작 시각)과 관리자가 같습니다. */
    private static final String DONE_GROUPS =
            """
            SELECT r.target_account_id, r.handled_at, r.handled_by, min(r.status) AS status,
                   count(DISTINCT r.reporter_account_id) AS reporters, array_agg(r.reason) AS reasons,
                   p.nickname, p.profile_img_id
            FROM taster_reports r
            JOIN user_profiles p ON p.account_id = r.target_account_id
            WHERE r.handled_at IS NOT NULL AND r.appeal_id IS NULL AND (?::text IS NULL OR p.nickname ILIKE ? ESCAPE '\\')
            GROUP BY r.target_account_id, r.handled_at, r.handled_by, p.nickname, p.profile_img_id
            """;

    private final JdbcTemplate jdbc;
    private final ReportThresholds thresholds;

    public TasterReportModeration(@CommunityDatabase JdbcTemplate jdbc, ReportThresholds thresholds) {
        this.jdbc = jdbc;
        this.thresholds = thresholds;
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<ReportedTaster> openTasters(ListCursor after, int limit) {
        return jdbc.query(
                """
                SELECT m.account_id, m.review_requested_at, m.hidden_at, p.nickname, p.profile_img_id,
                       (SELECT count(DISTINCT r.reporter_account_id) FROM taster_reports r
                        WHERE r.target_account_id = m.account_id AND r.status IN ('PENDING', 'ACTIONED')) AS reporters,
                       (SELECT array_agg(r.reason) FROM taster_reports r
                        WHERE r.target_account_id = m.account_id AND r.status IN ('PENDING', 'ACTIONED')) AS reasons,
                       EXISTS (SELECT 1 FROM taster_appeals a
                               WHERE a.account_id = m.account_id AND a.appeal_st = 'PENDING') AS appeal_pending
                FROM taster_moderations m
                JOIN user_profiles p ON p.account_id = m.account_id
                WHERE m.review_requested_at IS NOT NULL AND (m.review_requested_at, m.account_id) > (?, ?)
                ORDER BY m.review_requested_at, m.account_id
                LIMIT ?
                """,
                OPEN_MAPPER,
                after.atUtc(),
                after.id(),
                limit);
    }

    /** 확인할 맛객 수입니다. 왼쪽 메뉴 수(CommunityAdminQueue.tasterReports)와 같은 조건입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countOpen() {
        return jdbc.queryForObject(
                "SELECT count(*) FROM taster_moderations WHERE review_requested_at IS NOT NULL", Integer.class);
    }

    /** query가 있으면 닉네임에 그 글자가 든 맛객만 봅니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<ReportDecisionRow> decisions(ListCursor before, String query, int limit) {
        String pattern = query == null || query.isBlank() ? null : LikePatterns.contains(query.strip());
        return jdbc.query(
                "SELECT * FROM (" + DONE_GROUPS + ") g WHERE (handled_at, target_account_id) < (?, ?)"
                        + " ORDER BY handled_at DESC, target_account_id DESC LIMIT ?",
                DONE_MAPPER,
                pattern,
                pattern,
                before.atUtc(),
                before.id(),
                limit);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countDecisions(String query) {
        String pattern = query == null || query.isBlank() ? null : LikePatterns.contains(query.strip());
        return jdbc.queryForObject("SELECT count(*) FROM (" + DONE_GROUPS + ") g", Integer.class, pattern, pattern);
    }

    /** 오른쪽 칸입니다. 받은 신고는 남은 신고(확인 전 + 신고 맞음)를 최근 것부터 보여 줍니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public ReportedTasterDetail detail(UUID accountId) {
        List<ReportItem> reports = validReports(jdbc, accountId);
        return jdbc
                .query(
                        """
                        SELECT p.account_id, p.nickname, p.intro, p.profile_img_id, p.reg_dt, m.hidden_at,
                               (SELECT count(*) FROM user_subscriptions s
                                WHERE s.target_account_id = p.account_id AND s.subscription_st = 'ACTIVE') AS subscribers,
                               EXISTS (SELECT 1 FROM taster_appeals a
                                       WHERE a.account_id = p.account_id AND a.appeal_st = 'PENDING') AS appeal_pending
                        FROM user_profiles p
                        LEFT JOIN taster_moderations m ON m.account_id = p.account_id
                        WHERE p.account_id = ?
                        """,
                        (rs, row) -> new ReportedTasterDetail(
                                accountId,
                                rs.getString("nickname"),
                                rs.getString("intro"),
                                ProfileQueries.avatarUrl(rs, accountId),
                                JdbcTimes.instant(rs, "reg_dt"),
                                rs.getInt("subscribers"),
                                (int) reports.stream()
                                        .map(ReportItem::reporterNo)
                                        .distinct()
                                        .count(),
                                JdbcTimes.instant(rs, "hidden_at"),
                                rs.getBoolean("appeal_pending"),
                                reports),
                        accountId)
                .stream()
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "맛객 정보를 찾을 수 없어요."));
    }

    /** 확인 전 신고를 한 번에 처리합니다. 확인 전 신고가 없으면(다른 관리자가 먼저 처리) 409입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void decide(UUID accountId, ReportDecision decision, UUID adminId) {
        if (!ProfileQueries.lock(jdbc, accountId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "맛객 정보를 찾을 수 없어요.");
        }
        int handled = jdbc.update(
                """
                UPDATE taster_reports SET status = ?, handled_at = now(), handled_by = ?
                WHERE target_account_id = ? AND status = 'PENDING'
                """,
                decision.reportStatus(),
                adminId,
                accountId);
        if (handled == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 처리한 신고예요.");
        thresholds.apply(accountId, true);
        AdminActionLogs.write(
                jdbc,
                adminId,
                decision == ReportDecision.KEEP ? "TASTER_REPORTS_KEEP" : "TASTER_REPORTS_CLEAR",
                "TASTER",
                accountId,
                null,
                handled + "건");
    }

    /**
     * 남은 신고(확인 전 + 신고 맞음)를 최근 것부터 읽습니다. 신고한 사람은 처음 신고한 순서대로 1부터 번호를 붙입니다. 이의 신청
     * 화면(TasterAppealModeration)도 같은 목록을 씁니다.
     */
    static List<ReportItem> validReports(JdbcTemplate jdbc, UUID accountId) {
        return reports(jdbc, "r.target_account_id = ? AND r.status IN ('PENDING', 'ACTIONED')", accountId);
    }

    /** where 조건(코드의 고정 문자열)에 맞는 신고를 최근 것부터 읽습니다. */
    static List<ReportItem> reports(JdbcTemplate jdbc, String where, Object... args) {
        List<StoredReport> stored = jdbc.query(
                "SELECT r.report_id, r.reason, r.memo, r.place_id, r.reg_dt, r.status, r.reporter_account_id"
                        + " FROM taster_reports r WHERE " + where + " ORDER BY r.reg_dt, r.report_id",
                (rs, row) -> new StoredReport(
                        new ReportItem(
                                rs.getObject("report_id", UUID.class),
                                ReportReason.valueOf(rs.getString("reason")),
                                rs.getString("memo"),
                                rs.getObject("place_id", UUID.class),
                                null,
                                JdbcTimes.instant(rs, "reg_dt"),
                                rs.getString("status"),
                                0),
                        rs.getObject("reporter_account_id", UUID.class)),
                args);
        Map<UUID, Integer> reporterNumbers = new HashMap<>();
        return stored.stream()
                .map(report -> {
                    ReportItem item = report.item();
                    int number =
                            reporterNumbers.computeIfAbsent(report.reporterId(), key -> reporterNumbers.size() + 1);
                    return new ReportItem(
                            item.reportId(),
                            item.reason(),
                            item.memo(),
                            item.placeId(),
                            null,
                            item.reportedAt(),
                            item.status(),
                            number);
                })
                .toList()
                .reversed();
    }

    /** 신고한 사람 번호를 붙이기 전의 신고입니다. 신고한 사람 ID는 화면에 보내지 않습니다. */
    private record StoredReport(ReportItem item, UUID reporterId) {}
}
