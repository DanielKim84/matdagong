package kr.matdagong.community;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.module.TasterDirectory.AuthorProfile;
import kr.matdagong.common.module.TasterDirectory.SubscribedTaster;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.block.TasterBlockService;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.report.ReportThresholds;
import kr.matdagong.community.report.TasterReportService;
import kr.matdagong.community.setting.OperationSettingsStore;
import kr.matdagong.community.subscription.SubscriptionPlanCatalog;
import kr.matdagong.community.subscription.SubscriptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 장소 모듈이 기록 작성자·가려진 맛객·피하고 싶은 조건·구독한 맛객을 묻고 맛객 기록 수를 적을 때(TasterDirectory) 실제 스키마로
 * 맞게 답하는지 확인합니다.
 */
class TasterDirectoryAdapterIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID TASTER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID HIDDEN = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private TasterDirectoryAdapter directory;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_subscriptions");
        directory = new TasterDirectoryAdapter(
                jdbc,
                new TasterReportService(
                        jdbc,
                        new ReportThresholds(
                                jdbc,
                                new NotificationService(jdbc, new OperationSettingsStore(jdbc)),
                                new OperationSettingsStore(jdbc))),
                new TasterBlockService(
                        jdbc,
                        new SubscriptionService(
                                jdbc,
                                new NotificationService(jdbc, new OperationSettingsStore(jdbc)),
                                new SubscriptionPlanCatalog(jdbc))));
        profile(TASTER, "골목맛객");
        profile(HIDDEN, "가려진맛객");
        jdbc.update("INSERT INTO taster_moderations (account_id, hidden_at) VALUES (?, now())", HIDDEN);
    }

    @Test
    void 작성자_닉네임과_신고로_가려졌는지를_돌려주고_프로필이_없으면_비어_있다() {
        assertThat(directory.authorProfile(TASTER)).contains(new AuthorProfile("골목맛객", false));
        assertThat(directory.authorProfile(HIDDEN)).contains(new AuthorProfile("가려진맛객", true));
        assertThat(directory.authorProfile(UUID.randomUUID())).isEmpty();
    }

    @Test
    void 가려진_맛객만_돌려준다() {
        assertThat(directory.hiddenTasters()).containsExactly(HIDDEN);
    }

    @Test
    void 구독한_맛객은_지금_이용_중인_구독만이고_회차가_끝났으면_정리_전이어도_뺀다() {
        UUID viewer = UUID.randomUUID();
        profile(viewer, "나");
        subscription(viewer, TASTER, null);
        // 기본 자동 연장이라 끝난 뒤 2시간(SubscriptionQueries.RENEWAL_GRACE)까지는 이용 중으로 보므로 그보다 앞에 끝난 회차로 둡니다.
        subscription(viewer, HIDDEN, "now() - INTERVAL '3 hours'");

        assertThat(directory.subscribedTasters(viewer)).containsExactly(TASTER);
        // 피드 구독 갈래·스토리 줄(장소 PlaceBrowseService)이 쓰는 목록도 끝난 회차를 뺍니다.
        assertThat(directory.subscriptions(viewer))
                .extracting(SubscribedTaster::tasterId)
                .containsExactly(TASTER);
        assertThat(directory.subscribedTasters(null)).isEmpty();
        assertThat(directory.subscriptions(null)).isEmpty();
    }

    @Test
    void 구독_맛객_목록은_구독_관리와_같이_최근에_구독한_맛객부터이고_프로필이_없는_맛객은_뺀다() {
        UUID viewer = UUID.randomUUID();
        UUID recent = UUID.fromString("33333333-3333-3333-3333-333333333333");
        profile(viewer, "나");
        profile(recent, "새맛객");
        subscription(viewer, TASTER, "now() + INTERVAL '1 month'");
        subscription(viewer, recent, "now() + INTERVAL '1 month'");
        subscription(viewer, UUID.randomUUID(), "now() + INTERVAL '1 month'");
        jdbc.update(
                "UPDATE user_subscriptions SET started_dt = now() - INTERVAL '2 days' WHERE target_account_id = ?",
                TASTER);

        assertThat(directory.subscriptions(viewer))
                .extracting(SubscribedTaster::tasterId)
                .containsExactly(recent, TASTER);
    }

    @Test
    void 그_계정이_고른_피하고_싶은_조건_이름만_돌려준다() {
        String condition = jdbc.queryForObject(
                "SELECT tag_name FROM taste_tags WHERE tag_group = 'VISIT' ORDER BY sort_order LIMIT 1", String.class);
        jdbc.update(
                "INSERT INTO user_excluded_tags (account_id, tag_id) SELECT ?, tag_id FROM taste_tags WHERE tag_name = ?",
                TASTER,
                condition);

        assertThat(directory.excludedConditions(TASTER)).containsExactly(condition);
        assertThat(directory.excludedConditions(HIDDEN)).isEmpty();
    }

    @Test
    void 맛객_기록_수는_한_명씩_적거나_통째로_바꾸고_프로필이_없거나_기록이_없으면_줄을_두지_않는다() {
        directory.saveRecordCounts(TASTER, new PublicRecordCounts(3, 1));
        directory.saveRecordCounts(UUID.randomUUID(), new PublicRecordCounts(2, 0));
        assertThat(recordCounts()).isEqualTo(Map.of(TASTER, new PublicRecordCounts(3, 1)));

        directory.saveRecordCounts(TASTER, PublicRecordCounts.NONE);
        assertThat(recordCounts()).isEmpty();

        directory.saveRecordCounts(TASTER, new PublicRecordCounts(1, 0));
        directory.replaceRecordCounts(
                Map.of(HIDDEN, new PublicRecordCounts(4, 4), UUID.randomUUID(), new PublicRecordCounts(1, 1)));
        assertThat(recordCounts()).isEqualTo(Map.of(HIDDEN, new PublicRecordCounts(4, 4)));
    }

    private static Map<UUID, PublicRecordCounts> recordCounts() {
        Map<UUID, PublicRecordCounts> counts = new HashMap<>();
        jdbc.query("SELECT account_id, public_record_count, public_cafe_count FROM taster_record_stats", rs -> {
            counts.put(
                    rs.getObject("account_id", UUID.class),
                    new PublicRecordCounts(rs.getInt("public_record_count"), rs.getInt("public_cafe_count")));
        });
        return counts;
    }

    /** 구독 한 건과 그 활성 회차를 넣습니다. endSql이 null이면 기간 없는 무료 구독, 있으면 그 시각에 끝나는 유료 회차입니다. */
    private static void subscription(UUID subscriber, UUID target, String endSql) {
        UUID subscriptionId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO user_subscriptions (subscription_id, subscriber_id, target_account_id, subscription_type)
                VALUES (?, ?, ?, ?)
                """,
                subscriptionId,
                subscriber,
                target,
                endSql == null ? "FREE" : "PAID");
        jdbc.update(
                endSql == null
                        ? """
                        INSERT INTO user_subscription_history (subscription_history_id, subscription_id, subscription_type,
                                                               period_st, start_dt)
                        VALUES (?, ?, 'FREE', 'ACTIVE', now())
                        """
                        : """
                        INSERT INTO user_subscription_history (subscription_history_id, subscription_id, subscription_type,
                                                               period_st, term_months, price_amt, start_dt, end_dt)
                        VALUES (?, ?, 'PAID', 'ACTIVE', 1, 0, now() - INTERVAL '2 months', %s)
                        """
                                .formatted(endSql),
                UUID.randomUUID(),
                subscriptionId);
    }

    private static void profile(UUID accountId, String nickname) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
    }
}
