package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.UserAdminModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.activity.UserActivityRecorder;
import kr.matdagong.community.activity.UserActivityRecorder.DeviceKind;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.ReportThresholds;
import kr.matdagong.community.report.TasterReportService;
import kr.matdagong.community.setting.OperationSettingsStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 사용자 관리의 막기·목록·처리 내역과, 앱 사용 기록·사용자 현황 숫자를 실제 스키마로 확인합니다. */
class UserAdministrationIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ADMIN = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    private static final UUID TASTER = UUID.fromString("30000000-0000-0000-0000-000000000001");
    private static final UUID OTHER = UUID.fromString("30000000-0000-0000-0000-000000000002");
    /** 한국 시간 2026-12-18 12:00입니다. */
    private static final Instant NOW = Instant.parse("2026-12-18T03:00:00Z");

    private UserAdministration users;
    private TasterReportService reports;
    private OperationSettingsStore settings;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, admin_action_logs, taster_moderations");
        settings = new OperationSettingsStore(jdbc);
        users = new UserAdministration(jdbc, settings, Clock.fixed(NOW, ZoneOffset.UTC));
        reports = new TasterReportService(
                jdbc, new ReportThresholds(jdbc, new NotificationService(jdbc, settings), settings));
        profile(TASTER, "홍보왕", NOW.minus(Duration.ofDays(12)));
        profile(OTHER, "맛객 민지", NOW.minus(Duration.ofDays(100)));
    }

    @Test
    void 막으면_다른_사람에게_가려지고_막은_계정_칩에_보이며_풀면_돌아온다() {
        users.block(TASTER, "MATDAGONG", "광고 사진 반복", ADMIN);
        users.block(TASTER, "MATDAGONG", "두 번 누름", ADMIN);

        assertThat(reports.hiddenTasters()).containsExactly(TASTER);
        assertThat(ProfileQueries.isHiddenFromOthers(jdbc, TASTER)).isTrue();
        assertThat(users.users(UserFilter.BLOCKED, null, null, ListCursor.NEWEST, 21))
                .extracting(UserRow::accountId)
                .containsExactly(TASTER);
        assertThat(users.counts(null, null)).containsEntry("ALL", 2).containsEntry("BLOCKED", 1);
        List<HistoryItem> history = history(HistoryCursor.FIRST);
        assertThat(history).singleElement().satisfies(item -> {
            assertThat(item.type()).isEqualTo("BLOCK");
            assertThat(item.reason()).isEqualTo("MATDAGONG");
            assertThat(item.memo()).isEqualTo("광고 사진 반복");
            assertThat(item.adminId()).isEqualTo(ADMIN);
        });

        users.unblock(TASTER, ADMIN);

        assertThat(reports.hiddenTasters()).isEmpty();
        assertThat(users.detail(TASTER).blockedAt()).isNull();
        assertThat(history(HistoryCursor.FIRST)).extracting(HistoryItem::action).containsExactly("UNBLOCK", "BLOCK");
    }

    @Test
    void 처리_내역은_자동_가림까지_최근_순서로_이어_읽고_같은_시각이면_출처_ID_순서다() {
        // 관리 기록 25줄(1분 간격)과, 그 가운데 한 줄과 같은 시각의 자동 가림입니다.
        Instant newest = NOW.minus(Duration.ofMinutes(1));
        List<UUID> logIds = new java.util.ArrayList<>();
        for (int i = 0; i < 25; i++) {
            UUID logId = new UUID(0, i + 1);
            logIds.add(logId);
            jdbc.update(
                    """
                    INSERT INTO admin_action_logs (log_id, admin_id, action_cd, target_type, target_id, reg_dt)
                    VALUES (?, ?, 'USER_BLOCK', 'TASTER', ?, ?)
                    """,
                    logId,
                    ADMIN,
                    TASTER.toString(),
                    java.sql.Timestamp.from(newest.minus(Duration.ofMinutes(i))));
        }
        Instant hiddenAt = newest.minus(Duration.ofMinutes(10));
        jdbc.update(
                "INSERT INTO taster_moderations (account_id, hidden_at) VALUES (?, ?)",
                TASTER,
                java.sql.Timestamp.from(hiddenAt));

        List<HistoryEntry> first = users.history(TASTER, HistoryCursor.FIRST, 11);
        // 같은 시각이면 출처 이름의 내림차순이라 관리 기록(LOG)이 자동 가림(HIDE)보다 앞입니다.
        assertThat(first).hasSize(11);
        assertThat(first.get(10).item().type()).isEqualTo("BLOCK");
        assertThat(first.get(10).item().at()).isEqualTo(hiddenAt);
        List<HistoryEntry> second = users.history(TASTER, first.get(10).position(), 11);
        assertThat(second.getFirst().item().type()).isEqualTo("HIDE");
        assertThat(second.getFirst().position().encode()).startsWith("HIDE|");
        List<HistoryEntry> rest = users.history(
                TASTER, HistoryCursor.parseOr(second.getLast().position().encode()), 11);

        // 이어 읽은 세 묶음을 붙이면 26줄이 빠지거나 겹치지 않고 최근 순서입니다. 마지막 묶음은 남은 4줄뿐입니다.
        assertThat(rest).hasSize(4);
        List<HistoryEntry> all = new java.util.ArrayList<>(first);
        all.addAll(second);
        all.addAll(rest);
        assertThat(all).hasSize(26).isSortedAccordingTo(HistoryCursor.LATEST_FIRST);
        assertThat(all.stream()
                        .filter(entry -> entry.position().source().equals(HistoryCursor.LOG))
                        .map(entry -> entry.position().id()))
                .containsExactlyElementsOf(logIds);
        assertThat(users.history(TASTER, rest.getLast().position(), 11)).isEmpty();
    }

    @Test
    void 처리_내역_위치가_틀리면_막는다() {
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> HistoryCursor.parseOr("NOPE|1|" + TASTER))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThat(HistoryCursor.parseOr(null)).isEqualTo(HistoryCursor.FIRST);
    }

    @Test
    void 닉네임_일부나_이메일로_찾은_계정으로_목록을_거른다() {
        assertThat(users.users(UserFilter.ALL, "민지", null, ListCursor.NEWEST, 21))
                .extracting(UserRow::nickname)
                .containsExactly("맛객 민지");
        assertThat(users.users(UserFilter.ALL, null, List.of(TASTER), ListCursor.NEWEST, 21))
                .extracting(UserRow::accountId)
                .containsExactly(TASTER);
        // 최근 가입 순서입니다.
        assertThat(users.users(UserFilter.ALL, null, null, ListCursor.NEWEST, 21))
                .extracting(UserRow::accountId)
                .containsExactly(TASTER, OTHER);
        assertThat(users.counts("민지", null)).containsEntry("ALL", 1);
    }

    @Test
    void 닉네임_찾기의_퍼센트와_밑줄은_글자_그대로_찾는다() {
        UUID percent = UUID.fromString("30000000-0000-0000-0000-000000000009");
        profile(percent, "100%_맛객", NOW.minus(Duration.ofDays(1)));

        assertThat(users.users(UserFilter.ALL, "%", null, ListCursor.NEWEST, 21))
                .extracting(UserRow::accountId)
                .containsExactly(percent);
        assertThat(users.counts("_", null)).containsEntry("ALL", 1);
    }

    @Test
    void 앱_사용은_한_사람당_1분에_한_번만_쓰고_현황_숫자로_센다() {
        UserActivityRecorder now = new UserActivityRecorder(jdbc, settings, Clock.fixed(NOW, ZoneOffset.UTC));
        now.record(TASTER, DeviceKind.ANDROID);
        jdbc.update("UPDATE user_activity SET last_seen_at = last_seen_at - interval '10 seconds'");
        // 1분 안에 다시 와도 쓰지 않으므로 위에서 바꾼 시각이 그대로입니다.
        now.record(TASTER, DeviceKind.ANDROID);
        assertThat(jdbc.queryForObject(
                        "SELECT last_seen_at < ? FROM user_activity", Boolean.class, java.sql.Timestamp.from(NOW)))
                .isTrue();
        // 가입하지 않은 계정은 남지 않습니다.
        now.record(UUID.randomUUID(), DeviceKind.PC);
        // 어제 같은 시각보다 이른 시각에 OTHER가 아이폰으로 썼습니다.
        new UserActivityRecorder(jdbc, settings, Clock.fixed(NOW.minus(Duration.ofHours(25)), ZoneOffset.UTC))
                .record(OTHER, DeviceKind.IOS);

        UserStats stats = users.stats();

        assertThat(stats.total()).isEqualTo(2);
        assertThat(stats.activeNow()).isEqualTo(1);
        assertThat(stats.activeNowMinutes()).isEqualTo(5);
        assertThat(stats.activeToday()).isEqualTo(1);
        assertThat(stats.activeYesterdaySameTime()).isEqualTo(1);
        assertThat(stats.devices())
                .containsEntry("ANDROID", 1)
                .containsEntry("IOS", 1)
                .containsEntry("PC", 0);
        assertThat(stats.inactivity()).containsEntry("WITHIN_7", 2).containsEntry("OVER_90", 0);
        assertThat(stats.inactiveOver30Days()).isZero();
        assertThat(stats.signups()).hasSize(14);
        assertThat(stats.signups().getLast().day()).isEqualTo(java.time.LocalDate.of(2026, 12, 18));
        assertThat(stats.signups().stream().mapToInt(DailyCount::count).sum()).isEqualTo(1);
        assertThat(UserActivityRecorder.DeviceKind.fromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"))
                .isEqualTo(DeviceKind.IOS);
    }

    @Test
    void 운영_설정을_바꾸면_지금_쓰는_사람_기준과_새_가입_막대_수와_사용_기록_보관이_바뀐다() {
        // 7분 전에 쓴 사람은 처음 기준(5분)으로는 "지금 쓰는 사람"이 아닙니다. 이틀 전에 쓴 기록도 하나 둡니다.
        new UserActivityRecorder(jdbc, settings, Clock.fixed(NOW.minus(Duration.ofMinutes(7)), ZoneOffset.UTC))
                .record(TASTER, DeviceKind.ANDROID);
        new UserActivityRecorder(jdbc, settings, Clock.fixed(NOW.minus(Duration.ofDays(2)), ZoneOffset.UTC))
                .record(OTHER, DeviceKind.PC);
        assertThat(users.stats().activeNow()).isZero();

        settings.update(
                Map.of(
                        OperationSetting.STATS_ACTIVE_NOW_MINUTES, "10",
                        OperationSetting.STATS_SIGNUP_DAYS, "7",
                        OperationSetting.ACTIVITY_KEEP_DAYS, "2"),
                ADMIN);
        try {
            UserStats stats = users.stats();
            assertThat(stats.activeNow()).isEqualTo(1);
            assertThat(stats.activeNowMinutes()).isEqualTo(10);
            assertThat(stats.signups()).hasSize(7);

            // 보관 2일: 이틀 전 날짜까지는 남고 그 전 날만 지웁니다.
            jdbc.update("UPDATE user_daily_activity SET activity_day = activity_day - 1 WHERE account_id = ?", OTHER);
            new UserActivityRecorder(jdbc, settings, Clock.fixed(NOW, ZoneOffset.UTC)).deleteOldDays();
            assertThat(jdbc.queryForList("SELECT account_id FROM user_daily_activity", UUID.class))
                    .containsExactly(TASTER);
        } finally {
            // 설정 표는 테스트마다 비우지 않으므로 처음 값으로 돌려놓습니다.
            settings.update(
                    Map.of(
                            OperationSetting.STATS_ACTIVE_NOW_MINUTES, "5",
                            OperationSetting.STATS_SIGNUP_DAYS, "14",
                            OperationSetting.ACTIVITY_KEEP_DAYS, "90"),
                    ADMIN);
        }
    }

    @Test
    void 쓴_기록이_없으면_가입_시각부터_안_쓴_기간을_센다() {
        UserStats stats = users.stats();

        assertThat(stats.inactivity())
                .containsEntry("WITHIN_7", 0)
                .containsEntry("WITHIN_30", 1)
                .containsEntry("OVER_90", 1);
        assertThat(stats.inactiveOver30Days()).isEqualTo(1);
    }

    private List<HistoryItem> history(HistoryCursor before) {
        return users.history(TASTER, before, 30).stream()
                .map(HistoryEntry::item)
                .toList();
    }

    private static void profile(UUID accountId, String nickname, Instant joinedAt) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant, reg_dt) VALUES (?, ?, 1, ?)",
                accountId,
                nickname,
                java.sql.Timestamp.from(joinedAt));
    }
}
