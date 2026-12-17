package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.ReportModerationModels.*;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.ReportThresholds;
import kr.matdagong.community.report.TasterAppealService.AppealStatus;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "이의 신청" 화면입니다. 확인할 것은 먼저 온 신청부터, 처리 끝은 최근 처리한 것부터 보여 줍니다. 처리는 두 가지이고
 * 둘 다 관리자 답변을 받아 앱 알림으로 보냅니다(2026-12-16 사용자 결정).
 * <ul>
 *   <li>고른 신고 지우기: 해명된 신고만 지우고(DISMISSED) 나머지 확인 전 신고는 신고 맞음(ACTIONED)으로 남깁니다. 남은 신고가 5명
 *       아래면 가림이 저절로 풀립니다(ReportThresholds).
 *   <li>받아들이지 않음: 신고를 지우지 않고 확인 전 신고는 신고 맞음으로 남깁니다. 15일 뒤 다시 신청할 수 있습니다.
 * </ul>
 */
@Service
public class TasterAppealModeration {
    private static final RowMapper<AppealRow> ROW_MAPPER = (rs, row) -> {
        UUID accountId = rs.getObject("account_id", UUID.class);
        return new AppealRow(
                rs.getObject("appeal_id", UUID.class),
                accountId,
                rs.getString("nickname"),
                ProfileQueries.avatarUrl(rs, accountId),
                rs.getObject("hidden_at") != null,
                rs.getBoolean("after_keep"),
                rs.getInt("reporters"),
                JdbcTimes.instant(rs, "reg_dt"),
                AppealStatus.valueOf(rs.getString("appeal_st")),
                (Integer) rs.getObject("removed_reports"),
                rs.getObject("handled_by", UUID.class),
                JdbcTimes.instant(rs, "handled_at"));
    };

    private static final String ROWS =
            """
            SELECT a.appeal_id, a.account_id, a.appeal_st, a.removed_reports, a.handled_by, a.handled_at, a.reg_dt,
                   p.nickname, p.profile_img_id, m.hidden_at,
                   (SELECT count(DISTINCT r.reporter_account_id) FROM taster_reports r
                    WHERE r.target_account_id = a.account_id AND r.status IN ('PENDING', 'ACTIONED')) AS reporters,
                   EXISTS (SELECT 1 FROM taster_reports r
                           WHERE r.target_account_id = a.account_id AND r.status = 'ACTIONED' AND r.appeal_id IS NULL
                             AND r.handled_at < a.reg_dt) AS after_keep
            FROM taster_appeals a
            JOIN user_profiles p ON p.account_id = a.account_id
            LEFT JOIN taster_moderations m ON m.account_id = a.account_id
            """;

    private final JdbcTemplate jdbc;
    private final ReportThresholds thresholds;
    private final NotificationService notifications;

    public TasterAppealModeration(
            @CommunityDatabase JdbcTemplate jdbc, ReportThresholds thresholds, NotificationService notifications) {
        this.jdbc = jdbc;
        this.thresholds = thresholds;
        this.notifications = notifications;
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<AppealRow> openAppeals(ListCursor after, int limit) {
        return jdbc.query(
                ROWS + " WHERE a.appeal_st = 'PENDING' AND (a.reg_dt, a.appeal_id) > (?, ?)"
                        + " ORDER BY a.reg_dt, a.appeal_id LIMIT ?",
                ROW_MAPPER,
                after.atUtc(),
                after.id(),
                limit);
    }

    /** 확인할 신청 수입니다. 왼쪽 메뉴 수(CommunityAdminQueue.appeals)와 같은 조건입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countOpen() {
        return jdbc.queryForObject("SELECT count(*) FROM taster_appeals WHERE appeal_st = 'PENDING'", Integer.class);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<AppealRow> handledAppeals(ListCursor before, String query, int limit) {
        String pattern = query == null || query.isBlank() ? null : LikePatterns.contains(query.strip());
        return jdbc.query(
                ROWS + " WHERE a.handled_at IS NOT NULL AND (a.handled_at, a.appeal_id) < (?, ?)"
                        + " AND (?::text IS NULL OR p.nickname ILIKE ? ESCAPE '\\')"
                        + " ORDER BY a.handled_at DESC, a.appeal_id DESC LIMIT ?",
                ROW_MAPPER,
                before.atUtc(),
                before.id(),
                pattern,
                pattern,
                limit);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countHandled(String query) {
        String pattern = query == null || query.isBlank() ? null : LikePatterns.contains(query.strip());
        return jdbc.queryForObject(
                """
                SELECT count(*) FROM taster_appeals a JOIN user_profiles p ON p.account_id = a.account_id
                WHERE a.handled_at IS NOT NULL AND (?::text IS NULL OR p.nickname ILIKE ? ESCAPE '\\')
                """,
                Integer.class,
                pattern,
                pattern);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public AppealDetail detail(UUID appealId) {
        AppealDetail appeal = jdbc
                .query(
                        """
                        SELECT a.*, p.nickname, p.profile_img_id, m.hidden_at,
                               (SELECT count(*) FROM taster_appeals earlier
                                WHERE earlier.account_id = a.account_id AND earlier.reg_dt <= a.reg_dt
                                  AND earlier.reg_dt >= COALESCE(m.hidden_at, '-infinity')) AS ordinal
                        FROM taster_appeals a
                        JOIN user_profiles p ON p.account_id = a.account_id
                        LEFT JOIN taster_moderations m ON m.account_id = a.account_id
                        WHERE a.appeal_id = ?
                        """,
                        (rs, row) -> {
                            UUID accountId = rs.getObject("account_id", UUID.class);
                            return new AppealDetail(
                                    appealId,
                                    accountId,
                                    rs.getString("nickname"),
                                    ProfileQueries.avatarUrl(rs, accountId),
                                    rs.getString("message"),
                                    JdbcTimes.instant(rs, "reg_dt"),
                                    AppealStatus.valueOf(rs.getString("appeal_st")),
                                    rs.getString("reply"),
                                    (Integer) rs.getObject("removed_reports"),
                                    rs.getObject("handled_by", UUID.class),
                                    JdbcTimes.instant(rs, "handled_at"),
                                    rs.getInt("ordinal"),
                                    JdbcTimes.instant(rs, "hidden_at"),
                                    null,
                                    List.of());
                        },
                        appealId)
                .stream()
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "이의 신청을 찾을 수 없어요."));
        List<ReportItem> reports = appeal.status() == AppealStatus.PENDING
                ? TasterReportModeration.validReports(jdbc, appeal.accountId())
                : TasterReportModeration.reports(jdbc, "r.appeal_id = ?", appealId);
        return appeal.with(lastDecision(appeal.accountId(), appeal.requestedAt()), reports);
    }

    /**
     * 신청을 처리합니다. removeReportIds가 비었으면 받아들이지 않음입니다. 이미 처리한 신청이면 409, 지울 신고가 이 맛객의 남은
     * 신고가 아니면 400입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void decide(UUID appealId, List<UUID> removeReportIds, String reply, UUID adminId) {
        String answer = reply == null ? "" : reply.strip();
        if (answer.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "맛객에게 보낼 답변을 적어 주세요.");
        UUID accountId = jdbc
                .query(
                        "SELECT account_id FROM taster_appeals WHERE appeal_id = ?",
                        (rs, row) -> rs.getObject(1, UUID.class),
                        appealId)
                .stream()
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "이의 신청을 찾을 수 없어요."));
        // 신고 받기·맛객 신고 처리와 같은 순서(프로필 먼저)로 잠근 뒤 신청이 아직 확인 전인지 봅니다.
        ProfileQueries.lock(jdbc, accountId);
        Boolean pending = jdbc.queryForObject(
                "SELECT appeal_st = 'PENDING' FROM taster_appeals WHERE appeal_id = ? FOR UPDATE",
                Boolean.class,
                appealId);
        if (!Boolean.TRUE.equals(pending)) throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 처리한 이의 신청이에요.");

        Set<UUID> removing = new HashSet<>(removeReportIds);
        if (!removing.isEmpty()) {
            Integer owned = jdbc.queryForObject(
                    """
                    SELECT count(*) FROM taster_reports
                    WHERE target_account_id = ? AND status IN ('PENDING', 'ACTIONED') AND report_id = ANY(?::uuid[])
                    """,
                    Integer.class,
                    accountId,
                    JdbcArrays.uuidParam(removing));
            if (owned != removing.size()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지울 신고를 다시 골라 주세요.");
            }
            jdbc.update(
                    """
                    UPDATE taster_reports SET status = 'DISMISSED', handled_at = now(), handled_by = ?, appeal_id = ?
                    WHERE report_id = ANY(?::uuid[])
                    """,
                    adminId,
                    appealId,
                    JdbcArrays.uuidParam(removing));
        }
        // 지우지 않은 확인 전 신고는 관리자가 보고 남긴 것이라 신고 맞음으로 남깁니다(맛객 신고 목록에서도 빠짐).
        jdbc.update(
                """
                UPDATE taster_reports SET status = 'ACTIONED', handled_at = now(), handled_by = ?, appeal_id = ?
                WHERE target_account_id = ? AND status = 'PENDING'
                """,
                adminId,
                appealId,
                accountId);
        boolean accepted = !removing.isEmpty();
        jdbc.update(
                """
                UPDATE taster_appeals
                SET appeal_st = ?, reply = ?, removed_reports = ?, handled_at = now(), handled_by = ?
                WHERE appeal_id = ?
                """,
                accepted ? "ACCEPTED" : "REJECTED",
                answer,
                removing.size(),
                adminId,
                appealId);
        thresholds.apply(accountId, false);
        notifications.appealAnswered(accountId, appealId, accepted, answer);
        AdminActionLogs.write(
                jdbc, adminId, accepted ? "APPEAL_ACCEPT" : "APPEAL_REJECT", "APPEAL", appealId, null, answer);
    }

    /** 신청 전에 맛객 신고 화면에서 마지막으로 처리한 일입니다. 없으면 null(자동 가림 뒤 바로 신청). */
    private LastDecision lastDecision(UUID accountId, Instant before) {
        return jdbc
                .query(
                        """
                        SELECT min(status) AS status, handled_by, handled_at FROM taster_reports
                        WHERE target_account_id = ? AND appeal_id IS NULL AND handled_at IS NOT NULL AND handled_at < ?
                        GROUP BY handled_at, handled_by ORDER BY handled_at DESC LIMIT 1
                        """,
                        (rs, row) -> new LastDecision(
                                ReportDecision.fromStatus(rs.getString("status")),
                                rs.getObject("handled_by", UUID.class),
                                JdbcTimes.instant(rs, "handled_at")),
                        accountId,
                        before.atOffset(ZoneOffset.UTC))
                .stream()
                .findFirst()
                .orElse(null);
    }
}
