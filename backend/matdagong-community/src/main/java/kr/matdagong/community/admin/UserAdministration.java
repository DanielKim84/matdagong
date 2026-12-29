package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.UserAdminModels.*;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.activity.UserActivityRecorder;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.ReportThresholds;
import kr.matdagong.community.subscription.SubscriptionQueries;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "사용자 관리"(맛객 찾기·상세·막기 표시)와 "사용자 현황"(숫자) 중 커뮤니티 DB 부분입니다.
 *
 * <p>계정을 막는 일 자체(로그인 막기)는 공통 로그인 서버가 하고, 관리자 서버(dagong-admin)가 그다음에 {@link #block}을 불러 맛다공
 * 안에서 그 맛객을 다른 사람에게 가립니다(taster_moderations.blocked_at, ProfileQueries.hiddenFromOthers).
 */
@Service
public class UserAdministration {
    private static final String ROW_COLUMNS =
            """
            SELECT p.account_id, p.nickname, p.profile_img_id, p.reg_dt, a.last_seen_at,
                   m.hidden_at IS NOT NULL AS is_hidden, m.blocked_at IS NOT NULL AS is_blocked
            FROM user_profiles p
            LEFT JOIN taster_moderations m ON m.account_id = p.account_id
            LEFT JOIN user_activity a ON a.account_id = p.account_id
            """;

    /** 칩·찾는 글자·이메일로 찾은 계정 목록을 거르는 조건입니다. 자리표시자는 filter 세 번, pattern 두 번, ids 두 번 순서입니다(filterArgs). */
    private static final String ROW_FILTER =
            """
            WHERE (?::text = 'ALL' OR (?::text = 'HIDDEN' AND m.hidden_at IS NOT NULL)
                                   OR (?::text = 'BLOCKED' AND m.blocked_at IS NOT NULL))
              AND (?::text IS NULL OR p.nickname ILIKE ? ESCAPE '\\')
              AND (?::uuid[] IS NULL OR p.account_id = ANY(?::uuid[]))
            """;

    private static final RowMapper<UserRow> ROW_MAPPER = (rs, row) -> {
        UUID accountId = rs.getObject("account_id", UUID.class);
        return new UserRow(
                accountId,
                rs.getString("nickname"),
                ProfileQueries.avatarUrl(rs, accountId),
                JdbcTimes.instant(rs, "reg_dt"),
                JdbcTimes.instant(rs, "last_seen_at"),
                rs.getBoolean("is_hidden"),
                rs.getBoolean("is_blocked"));
    };

    private final JdbcTemplate jdbc;
    private final OperationSettings settings;
    private final Clock clock;

    @Autowired
    public UserAdministration(@CommunityDatabase JdbcTemplate jdbc, OperationSettings settings) {
        this(jdbc, settings, Clock.systemUTC());
    }

    UserAdministration(JdbcTemplate jdbc, OperationSettings settings, Clock clock) {
        this.jdbc = jdbc;
        this.settings = settings;
        this.clock = clock;
    }

    /**
     * 가입한 맛객 목록(최근 가입 순서)입니다. query는 닉네임 일부, ids는 이메일로 찾은 계정(공통 로그인 서버에서 받음)이고 둘 다
     * 없으면 전체입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<UserRow> users(UserFilter filter, String query, List<UUID> ids, ListCursor before, int limit) {
        List<Object> args = filterArgs(filter, query, ids);
        args.add(before.atUtc());
        args.add(before.id());
        args.add(limit);
        return jdbc.query(
                ROW_COLUMNS + ROW_FILTER
                        + " AND (p.reg_dt, p.account_id) < (?, ?) ORDER BY p.reg_dt DESC, p.account_id DESC LIMIT ?",
                ROW_MAPPER,
                args.toArray());
    }

    /** 칩마다 찾는 글자에 맞는 수입니다(ALL·HIDDEN·BLOCKED). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Map<String, Integer> counts(String query, List<UUID> ids) {
        List<Object> args = filterArgs(UserFilter.ALL, query, ids);
        return jdbc.queryForObject(
                """
                SELECT count(*) AS all_count,
                       count(*) FILTER (WHERE m.hidden_at IS NOT NULL) AS hidden_count,
                       count(*) FILTER (WHERE m.blocked_at IS NOT NULL) AS blocked_count
                FROM user_profiles p
                LEFT JOIN taster_moderations m ON m.account_id = p.account_id
                """
                        + ROW_FILTER,
                (rs, row) -> Map.of(
                        UserFilter.ALL.name(), rs.getInt("all_count"),
                        UserFilter.HIDDEN.name(), rs.getInt("hidden_count"),
                        UserFilter.BLOCKED.name(), rs.getInt("blocked_count")),
                args.toArray());
    }

    /** 오른쪽 상세입니다. 처리 내역(history)은 장소 DB의 가린 사진과 합쳐야 해서 api가 채웁니다({@link #history}). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public UserDetail detail(UUID accountId) {
        UserDetail detail = jdbc
                .query(
                        """
                        SELECT p.account_id, p.nickname, p.profile_img_id, p.reg_dt, a.last_seen_at, a.device_kind,
                               m.hidden_at, m.blocked_at,
                               (SELECT count(*) FROM user_subscriptions s
                                WHERE s.target_account_id = p.account_id AND %s) AS subscribers,
                               (SELECT count(*) FROM taster_reports r
                                WHERE r.target_account_id = p.account_id AND %s) AS open_reports,
                               (SELECT count(*) FROM taster_appeals ap WHERE ap.account_id = p.account_id) AS appeals,
                               (SELECT ap.appeal_st FROM taster_appeals ap WHERE ap.account_id = p.account_id
                                ORDER BY ap.reg_dt DESC LIMIT 1) AS last_appeal_st
                        FROM user_profiles p
                        LEFT JOIN taster_moderations m ON m.account_id = p.account_id
                        LEFT JOIN user_activity a ON a.account_id = p.account_id
                        WHERE p.account_id = ?
                        """
                                .formatted(SubscriptionQueries.isCurrent("s"), ReportThresholds.remainingReports("r")),
                        (rs, row) -> new UserDetail(
                                accountId,
                                rs.getString("nickname"),
                                ProfileQueries.avatarUrl(rs, accountId),
                                JdbcTimes.instant(rs, "reg_dt"),
                                JdbcTimes.instant(rs, "last_seen_at"),
                                rs.getString("device_kind"),
                                JdbcTimes.instant(rs, "hidden_at"),
                                JdbcTimes.instant(rs, "blocked_at"),
                                rs.getInt("subscribers"),
                                rs.getInt("open_reports"),
                                rs.getInt("appeals"),
                                rs.getString("last_appeal_st"),
                                0,
                                null),
                        accountId)
                .stream()
                .findFirst()
                .orElseThrow(UserAdministration::notFound);
        return detail;
    }

    /** 맛다공 안에서 이 맛객을 다른 사람에게 가립니다. 이미 막혀 있으면 기록을 다시 남기지 않습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void block(UUID accountId, String scope, String reason, UUID adminId) {
        if (!ProfileQueries.exists(jdbc, accountId)) throw notFound();
        int changed = jdbc.update(
                """
                INSERT INTO taster_moderations (account_id, blocked_at) VALUES (?, now())
                ON CONFLICT (account_id) DO UPDATE SET blocked_at = now(), upd_dt = now()
                WHERE taster_moderations.blocked_at IS NULL
                """,
                accountId);
        if (changed > 0) AdminActionLogs.write(jdbc, adminId, "USER_BLOCK", "TASTER", accountId, scope, reason);
    }

    /** 가림을 풉니다(신고로 가려진 것은 그대로). 막혀 있지 않으면 아무 일도 하지 않습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void unblock(UUID accountId, UUID adminId) {
        if (!ProfileQueries.exists(jdbc, accountId)) throw notFound();
        int changed = jdbc.update(
                "UPDATE taster_moderations SET blocked_at = NULL, upd_dt = now()"
                        + " WHERE account_id = ? AND blocked_at IS NOT NULL",
                accountId);
        if (changed > 0) AdminActionLogs.write(jdbc, adminId, "USER_UNBLOCK", "TASTER", accountId, null, null);
    }

    /**
     * 사용자 현황 숫자입니다. 관리자 화면이 1분마다 다시 부릅니다. "지금 쓰는 사람"으로 세는 시간(분)과 새 가입 막대 수(일)는 관리자 "운영
     * 설정"에서 정합니다(STATS_ACTIVE_NOW_MINUTES 처음 5분, STATS_SIGNUP_DAYS 처음 14일). 화면 안내에 쓰도록 그 분 수도 함께 보냅니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public UserStats stats() {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, KoreaTime.ZONE);
        Timestamp todayStart = Timestamp.from(today.atStartOfDay(KoreaTime.ZONE).toInstant());
        Timestamp days7 = Timestamp.from(now.minus(Duration.ofDays(7)));
        Timestamp days30 = Timestamp.from(now.minus(Duration.ofDays(30)));
        Timestamp days90 = Timestamp.from(now.minus(Duration.ofDays(90)));
        int activeNowMinutes = settings.number(OperationSetting.STATS_ACTIVE_NOW_MINUTES);
        Map<String, Integer> numbers = jdbc.queryForObject(
                """
                SELECT (SELECT count(*) FROM user_profiles) AS total,
                       (SELECT count(*) FROM user_profiles WHERE reg_dt >= ?) AS joined_today,
                       (SELECT count(*) FROM user_activity WHERE last_seen_at >= ?) AS active_now,
                       (SELECT count(*) FROM user_daily_activity WHERE activity_day = ?) AS active_today,
                       (SELECT count(*) FROM user_daily_activity WHERE activity_day = ? AND first_seen_at <= ?)
                           AS active_yesterday
                """,
                (rs, row) -> Map.of(
                        "total", rs.getInt("total"),
                        "joinedToday", rs.getInt("joined_today"),
                        "activeNow", rs.getInt("active_now"),
                        "activeToday", rs.getInt("active_today"),
                        "activeYesterday", rs.getInt("active_yesterday")),
                todayStart,
                Timestamp.from(now.minus(Duration.ofMinutes(activeNowMinutes))),
                today,
                today.minusDays(1),
                Timestamp.from(now.minus(Duration.ofDays(1))));

        Map<String, Integer> devices = new LinkedHashMap<>();
        for (UserActivityRecorder.DeviceKind kind : UserActivityRecorder.DeviceKind.values())
            devices.put(kind.name(), 0);
        jdbc.query(
                """
                SELECT a.device_kind, count(*) AS users FROM user_activity a
                JOIN user_profiles p ON p.account_id = a.account_id
                GROUP BY a.device_kind
                """,
                rs -> {
                    devices.put(rs.getString("device_kind"), rs.getInt("users"));
                });

        // 앱을 쓴 기록이 없는 맛객(이 기능 전에 가입하고 아직 열지 않음)은 가입 시각부터 셉니다.
        Map<String, Integer> inactivity = jdbc.queryForObject(
                """
                SELECT count(*) FILTER (WHERE last_at >= ?) AS within7,
                       count(*) FILTER (WHERE last_at < ? AND last_at >= ?) AS within30,
                       count(*) FILTER (WHERE last_at < ? AND last_at >= ?) AS within90,
                       count(*) FILTER (WHERE last_at < ?) AS over90
                FROM (SELECT COALESCE(a.last_seen_at, p.reg_dt) AS last_at
                      FROM user_profiles p LEFT JOIN user_activity a ON a.account_id = p.account_id) x
                """,
                (rs, row) -> {
                    Map<String, Integer> buckets = new LinkedHashMap<>();
                    buckets.put("WITHIN_7", rs.getInt("within7"));
                    buckets.put("WITHIN_30", rs.getInt("within30"));
                    buckets.put("WITHIN_90", rs.getInt("within90"));
                    buckets.put("OVER_90", rs.getInt("over90"));
                    return buckets;
                },
                days7,
                days7,
                days30,
                days30,
                days90,
                days90);

        List<DailyCount> signups = jdbc.query(
                """
                SELECT d::date AS day, count(p.account_id) AS users
                FROM generate_series(?::date, ?::date, interval '1 day') d
                LEFT JOIN user_profiles p ON (p.reg_dt AT TIME ZONE '%s')::date = d::date
                GROUP BY d ORDER BY d
                """
                        .formatted(KoreaTime.ZONE_NAME),
                (rs, row) -> new DailyCount(rs.getObject("day", LocalDate.class), rs.getInt("users")),
                today.minusDays(settings.number(OperationSetting.STATS_SIGNUP_DAYS) - 1),
                today);

        return new UserStats(
                numbers.get("total"),
                numbers.get("joinedToday"),
                numbers.get("activeNow"),
                activeNowMinutes,
                numbers.get("activeToday"),
                numbers.get("activeYesterday"),
                inactivity.get("WITHIN_90") + inactivity.get("OVER_90"),
                devices,
                signups,
                inactivity);
    }

    /**
     * 이 DB에 남은 처리 내역 가운데 before보다 뒤(오래된 쪽)인 줄을 최근 순서로 limit줄까지 줍니다: 신고 처리·막기·이의 신청 처리
     * 기록(LOG)과 지금 자동으로 가려져 있으면 그 시각(HIDE, ID는 계정 ID). api가 가린 사진과 합쳐 한 묶음을 자릅니다
     * (HistoryCursor 설명).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<HistoryEntry> history(UUID accountId, HistoryCursor before, int limit) {
        ListCursor logsBefore = before.before(HistoryCursor.LOG);
        List<HistoryEntry> entries = new ArrayList<>(jdbc.query(
                """
                SELECT l.log_id, l.target_type, l.action_cd, l.reason, l.memo, l.admin_id, l.reg_dt
                FROM admin_action_logs l
                WHERE ((l.target_type = 'TASTER' AND l.target_id = ?::text)
                       OR (l.target_type = 'APPEAL' AND l.target_id IN (
                               SELECT appeal_id::text FROM taster_appeals WHERE account_id = ?)))
                  AND (l.reg_dt, l.log_id) < (?, ?)
                ORDER BY l.reg_dt DESC, l.log_id DESC
                LIMIT ?
                """,
                (rs, row) -> {
                    Instant at = JdbcTimes.instant(rs, "reg_dt");
                    return new HistoryEntry(
                            new HistoryCursor(at, HistoryCursor.LOG, rs.getObject("log_id", UUID.class)),
                            historyItem(
                                    rs.getString("target_type"),
                                    rs.getString("action_cd"),
                                    rs.getString("reason"),
                                    rs.getString("memo"),
                                    rs.getObject("admin_id", UUID.class),
                                    at));
                },
                accountId,
                accountId,
                logsBefore.atUtc(),
                logsBefore.id(),
                limit));
        ListCursor hideBefore = before.before(HistoryCursor.HIDE);
        jdbc.query(
                        """
                        SELECT hidden_at FROM taster_moderations
                        WHERE account_id = ? AND hidden_at IS NOT NULL AND (hidden_at, account_id) < (?, ?)
                        """,
                        (rs, row) -> JdbcTimes.instant(rs, "hidden_at"),
                        accountId,
                        hideBefore.atUtc(),
                        hideBefore.id())
                .forEach(hiddenAt -> entries.add(new HistoryEntry(
                        new HistoryCursor(hiddenAt, HistoryCursor.HIDE, accountId),
                        new HistoryItem("HIDE", "AUTO", null, null, null, hiddenAt))));
        entries.sort(HistoryCursor.LATEST_FIRST);
        return List.copyOf(entries.subList(0, Math.min(limit, entries.size())));
    }

    /** 관리 기록의 처리 코드를 화면이 읽는 종류·동작으로 바꿉니다(코드는 각 처리 서비스가 남긴 값). */
    private static HistoryItem historyItem(
            String targetType, String actionCode, String reason, String memo, UUID adminId, Instant at) {
        return switch (actionCode) {
            case "TASTER_REPORTS_KEEP" -> new HistoryItem("REPORT", "KEEP", null, memo, adminId, at);
            case "TASTER_REPORTS_CLEAR" -> new HistoryItem("REPORT", "CLEAR", null, memo, adminId, at);
            case "USER_BLOCK" -> new HistoryItem("BLOCK", "BLOCK", reason, memo, adminId, at);
            case "USER_UNBLOCK" -> new HistoryItem("BLOCK", "UNBLOCK", null, null, adminId, at);
            case "APPEAL_ACCEPT" -> new HistoryItem("APPEAL", "ACCEPT", null, null, adminId, at);
            case "APPEAL_REJECT" -> new HistoryItem("APPEAL", "REJECT", null, null, adminId, at);
            default -> new HistoryItem(targetType, actionCode, reason, memo, adminId, at);
        };
    }

    private static List<Object> filterArgs(UserFilter filter, String query, List<UUID> ids) {
        String pattern = LikePatterns.containsOrNull(query);
        String[] idArray = ids == null ? null : JdbcArrays.uuidParam(ids);
        List<Object> args = new ArrayList<>();
        args.add(filter.name());
        args.add(filter.name());
        args.add(filter.name());
        args.add(pattern);
        args.add(pattern);
        args.add(idArray);
        args.add(idArray);
        return args;
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "가입한 맛객이 아니에요.");
    }
}
