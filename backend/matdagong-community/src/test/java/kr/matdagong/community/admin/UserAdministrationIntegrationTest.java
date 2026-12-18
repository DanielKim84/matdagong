package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.UserAdminModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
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

    @BeforeEach
    void setUp() {
        truncate("user_profiles, admin_action_logs");
        users = new UserAdministration(jdbc, Clock.fixed(NOW, ZoneOffset.UTC));
        OperationSettingsStore settings = new OperationSettingsStore(jdbc);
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
        List<HistoryItem> history = users.detail(TASTER).history();
        assertThat(history).singleElement().satisfies(item -> {
            assertThat(item.type()).isEqualTo("BLOCK");
            assertThat(item.reason()).isEqualTo("MATDAGONG");
            assertThat(item.memo()).isEqualTo("광고 사진 반복");
            assertThat(item.adminId()).isEqualTo(ADMIN);
        });

        users.unblock(TASTER, ADMIN);

        assertThat(reports.hiddenTasters()).isEmpty();
        assertThat(users.detail(TASTER).blockedAt()).isNull();
        assertThat(users.detail(TASTER).history())
                .extracting(HistoryItem::action)
                .containsExactly("UNBLOCK", "BLOCK");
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
        UserActivityRecorder now = new UserActivityRecorder(jdbc, Clock.fixed(NOW, ZoneOffset.UTC));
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
        new UserActivityRecorder(jdbc, Clock.fixed(NOW.minus(Duration.ofHours(25)), ZoneOffset.UTC))
                .record(OTHER, DeviceKind.IOS);

        UserStats stats = users.stats();

        assertThat(stats.total()).isEqualTo(2);
        assertThat(stats.activeNow()).isEqualTo(1);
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
    void 쓴_기록이_없으면_가입_시각부터_안_쓴_기간을_센다() {
        UserStats stats = users.stats();

        assertThat(stats.inactivity())
                .containsEntry("WITHIN_7", 0)
                .containsEntry("WITHIN_30", 1)
                .containsEntry("OVER_90", 1);
        assertThat(stats.inactiveOver30Days()).isEqualTo(1);
    }

    private static void profile(UUID accountId, String nickname, Instant joinedAt) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant, reg_dt) VALUES (?, ?, 1, ?)",
                accountId,
                nickname,
                java.sql.Timestamp.from(joinedAt));
    }
}
