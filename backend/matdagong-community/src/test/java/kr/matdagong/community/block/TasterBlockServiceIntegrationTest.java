package kr.matdagong.community.block;

import static kr.matdagong.community.subscription.SubscriptionModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.block.BlockModels.BlockedTasterView;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.setting.OperationSettingsStore;
import kr.matdagong.community.subscription.SubscriptionPlanCatalog;
import kr.matdagong.community.subscription.SubscriptionService;
import kr.matdagong.community.taster.TasterService;
import kr.matdagong.community.taster.TasterService.Viewer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 맛객 차단이 차단한 사람에게만 적용되고, 둘 사이 구독을 끊고 다시 구독을 막는지 실제 스키마로 확인합니다. */
class TasterBlockServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private static final UUID TASTER = UUID.fromString("20000000-0000-0000-0000-000000000001");
    private static final UUID OTHER = UUID.fromString("20000000-0000-0000-0000-000000000002");

    private TasterBlockService blocks;
    private SubscriptionService subscriptions;
    private TasterService tasters;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_subscriptions, user_notifications");
        profile(ME, "나");
        profile(TASTER, "골목맛객");
        profile(OTHER, "면요리맛객");
        OperationSettingsStore settings = new OperationSettingsStore(jdbc);
        subscriptions = new SubscriptionService(
                jdbc, new NotificationService(jdbc, settings), new SubscriptionPlanCatalog(jdbc));
        blocks = new TasterBlockService(jdbc, subscriptions);
        tasters = new TasterService(jdbc, settings);
    }

    @Test
    void 차단하면_서로의_구독이_끊기고_다른_구독은_남으며_어느_쪽도_다시_구독하지_못한다() {
        subscriptions.subscribe(ME, free(TASTER));
        subscriptions.subscribe(TASTER, free(ME));
        subscriptions.subscribe(OTHER, free(ME));

        blocks.block(ME, TASTER);
        // 두 번 눌러도 같은 결과입니다.
        blocks.block(ME, TASTER);

        assertThat(subscriptions.marks(ME).tasterIds()).isEmpty();
        assertThat(subscriptions.subscribers(ME, null).items())
                .singleElement()
                .satisfies(view -> assertThat(view.subscriberAccountId()).isEqualTo(OTHER));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM user_subscription_history", Integer.class))
                .isOne();
        assertNotFound(() -> subscriptions.subscribe(TASTER, free(ME)));
        assertNotFound(() -> subscriptions.subscribe(ME, free(TASTER)));
    }

    @Test
    void 차단한_맛객은_나에게만_없는_맛객으로_보이고_풀면_다시_보인다() {
        blocks.block(ME, TASTER);

        assertThat(tasters.taster(Viewer.of(ME), TASTER)).isEmpty();
        assertThat(tasters.taster(Viewer.of(ME), OTHER)).isPresent();
        assertThat(tasters.taster(Viewer.of(OTHER), TASTER)).isPresent();
        // 차단당한 맛객에게 나는 그대로 보입니다(차단 사실을 알리지 않음).
        assertThat(tasters.taster(Viewer.of(TASTER), ME)).isPresent();
        assertThat(blocks.blockedBy(ME)).containsExactly(TASTER);
        assertThat(blocks.blockedBy(TASTER)).isEmpty();
        assertThat(blocks.blockedBy(null)).isEmpty();

        blocks.unblock(ME, TASTER);

        assertThat(tasters.taster(Viewer.of(ME), TASTER)).isPresent();
        assertThat(blocks.blockedBy(ME)).isEmpty();
        // 풀어도 끊긴 구독은 되살리지 않고, 다시 구독할 수는 있습니다.
        subscriptions.subscribe(ME, free(TASTER));
    }

    @Test
    void 차단한_맛객_목록은_최근에_차단한_맛객부터이고_탈퇴한_맛객은_빠진다() {
        blocks.block(ME, TASTER);
        jdbc.update("UPDATE taster_blocks SET reg_dt = now() - interval '1 hour' WHERE blocked_account_id = ?", TASTER);
        blocks.block(ME, OTHER);

        assertThat(blocks.blocked(ME, null).items())
                .extracting(BlockedTasterView::tasterName)
                .containsExactly("면요리맛객", "골목맛객");
        assertThat(blocks.blocked(ME, null).nextCursor()).isNull();
        assertThat(blocks.blocked(TASTER, null).items()).isEmpty();

        jdbc.update("DELETE FROM user_profiles WHERE account_id = ?", OTHER);

        assertThat(blocks.blocked(ME, null).items())
                .extracting(BlockedTasterView::tasterName)
                .containsExactly("골목맛객");
    }

    @Test
    void 나를_차단하거나_없는_맛객을_차단할_수_없다() {
        assertThatThrownBy(() -> blocks.block(ME, ME))
                .isInstanceOfSatisfying(
                        ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        assertNotFound(() -> blocks.block(ME, UUID.randomUUID()));
    }

    private static SubscribeRequest free(UUID target) {
        return new SubscribeRequest(target, SubscriptionType.FREE, null, true);
    }

    private static void assertNotFound(Runnable action) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                        exception.getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND));
    }

    private static void profile(UUID accountId, String nickname) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
    }
}
