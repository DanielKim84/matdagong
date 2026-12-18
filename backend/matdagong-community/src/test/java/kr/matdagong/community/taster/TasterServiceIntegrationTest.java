package kr.matdagong.community.taster;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.module.PlaceDirectory.TrustStats;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.setting.OperationSettingsStore;
import kr.matdagong.community.subscription.SubscriptionPlanCatalog;
import kr.matdagong.community.subscription.SubscriptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 맛객 목록이 DB의 태그 재료로 분류별 취향 일치율을 계산하고, 일치율 순서로 정렬하는지, 로그인 없는 공개 보기가 같은 모양에서
 * 비교값만 비우고 가려진 맛객을 빼는지 확인합니다.
 */
class TasterServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private TasterService service;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_subscriptions, user_notifications, taster_moderations");
        service = new TasterService(
                jdbc,
                new SubscriptionService(
                        jdbc,
                        new NotificationService(jdbc, new OperationSettingsStore(jdbc)),
                        new SubscriptionPlanCatalog(jdbc)));
    }

    @Test
    void 일치율은_내가_고른_분류별_겹친_비율_평균이다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        // 음식 종류 2개 중 1개, 맛·특징 1개 중 1개, 카페·디저트 1개 중 0개가 겹칩니다. 피하고 싶은 조건은 셈에 넣지 않습니다.
        profileTags(me, "한식", "일식", "매콤·얼큰", "커피 맛집");
        avoid(me, "주차 어려움");
        profileTags(taster, "한식", "매콤·얼큰");

        TasterModels.TasterView view = viewOf(service.tasters(me, Map.of()), taster);

        // (1/2 + 1/1 + 0/1) / 3
        assertThat(view.matchScore()).isEqualTo(50);
        assertThat(view.trustScore()).isNull();
        assertThat(view.trustLevel()).isNull();
    }

    @Test
    void 일치율_순서로_앞에_온다() {
        UUID me = profile("나");
        UUID cafe = profile("카페맛객");
        UUID restaurant = profile("식당맛객");
        profileTags(me, "한식", "일식", "커피 맛집");
        profileTags(cafe, "커피 맛집");
        profileTags(restaurant, "한식");

        List<TasterModels.TasterView> views = service.tasters(me, Map.of());

        // 카페맛객: 음식 종류 0/2, 카페·디저트 1/1 → 50. 식당맛객: 음식 종류 1/2, 카페·디저트 0/1 → 25
        assertThat(viewOf(views, cafe).matchScore()).isEqualTo(50);
        assertThat(viewOf(views, restaurant).matchScore()).isEqualTo(25);
        assertThat(views)
                .extracting(TasterModels.TasterView::tasterId)
                .containsExactly(cafe.toString(), restaurant.toString());
    }

    @Test
    void 같은_맛집_경험이_있으면_취향_일치와_합쳐_신뢰를_붙인다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        profileTags(me, "한식");
        profileTags(taster, "한식");

        TasterModels.TasterView view =
                viewOf(service.tasters(me, Map.of(taster, new TrustStats(taster, 10, 0, 100))), taster);

        assertThat(view.matchScore()).isEqualTo(100);
        assertThat(view.trustScore()).isEqualTo(100);
        assertThat(view.trustLevel()).isEqualTo(TasterModels.TrustLevel.TRUSTED);
    }

    @Test
    void 비교할_취향이_없으면_일치율은_null이고_신뢰는_경험만으로_낸다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        profileTags(taster, "한식");

        TasterModels.TasterView view =
                viewOf(service.tasters(me, Map.of(taster, new TrustStats(taster, 10, 0, null))), taster);

        assertThat(view.matchScore()).isNull();
        assertThat(view.trustScore()).isEqualTo(100);
    }

    @Test
    void 쉼표가_든_태그_이름도_나뉘지_않고_프로필이_없으면_일치율은_null이다() {
        jdbc.update("INSERT INTO taste_tags (tag_name, tag_group, sort_order) VALUES ('국밥, 순대', 'CUISINE', 199)");
        UUID me = profile("나");
        UUID taster = profile("맛객");
        profileTags(me, "국밥, 순대");
        profileTags(taster, "국밥, 순대", "한식");

        TasterModels.TasterView view = viewOf(service.tasters(me, Map.of()), taster);
        TasterModels.TasterView withoutProfile = viewOf(service.tasters(UUID.randomUUID(), Map.of()), taster);

        // 프로필 태그는 내 프로필 화면과 같은 태그 사전 순서(sort_order)입니다.
        assertThat(view.profileTags()).containsExactly("한식", "국밥, 순대");
        assertThat(view.matchScore()).isEqualTo(100);
        assertThat(withoutProfile.matchScore()).isNull();
    }

    @Test
    void 로그인_없는_공개_보기는_요청한_맛객만_순서대로_주고_비교값은_null이며_가려진_맛객과_없는_계정은_뺀다() {
        UUID first = profile("첫맛객");
        UUID second = profile("둘맛객");
        UUID hidden = profile("가린맛객");
        profile("안물은맛객");
        profileTags(first, "한식");
        jdbc.update("INSERT INTO taster_moderations (account_id, hidden_at) VALUES (?, now())", hidden);

        List<TasterModels.TasterView> views =
                service.publicTasters(new LinkedHashSet<>(List.of(second, UUID.randomUUID(), hidden, first)));

        assertThat(views)
                .extracting(TasterModels.TasterView::tasterId)
                .containsExactly(second.toString(), first.toString());
        assertThat(viewOf(views, first)).satisfies(view -> {
            assertThat(view.tasterName()).isEqualTo("첫맛객");
            assertThat(view.profileTags()).containsExactly("한식");
            assertThat(view.matchScore()).isNull();
            assertThat(view.trustScore()).isNull();
            assertThat(view.trustLevel()).isNull();
        });
        assertThat(service.publicTasters(Set.of())).isEmpty();
    }

    @Test
    void 맛객_목록은_상한까지_구독자_많은_맛객을_담고_내가_구독_중인_맛객은_상한과_상관없이_담는다() {
        UUID me = profile("나");
        UUID popular = profile("인기맛객");
        UUID second = profile("두번째맛객");
        UUID quiet = profile("조용한맛객");
        UUID mine = profile("내구독맛객");
        UUID hidden = profile("가린맛객");
        // 무료 구독은 한 사람이 한 맛객만이라 구독자마다 프로필을 따로 둡니다(구독자 8명).
        List<UUID> targets = List.of(popular, popular, popular, second, second, hidden, hidden, hidden);
        for (int index = 0; index < targets.size(); index++) {
            subscribe(profile("구독자" + index), targets.get(index));
        }
        subscribe(me, mine);
        jdbc.update("INSERT INTO taster_moderations (account_id, hidden_at) VALUES (?, now())", hidden);

        // 상한 2명: 구독자가 많은 인기맛객(3명)·두번째맛객(2명)이고, 가린 맛객(3명)은 세지 않습니다. 구독자 1명(나)인
        // 내구독맛객은 상한 밖이지만 내가 구독 중이라 담깁니다.
        List<TasterModels.TasterView> views = service.tasters(me, Map.of(), 2);

        assertThat(views)
                .extracting(TasterModels.TasterView::tasterId)
                .containsExactlyInAnyOrder(popular.toString(), second.toString(), mine.toString())
                .doesNotContain(quiet.toString(), hidden.toString(), me.toString());
        // 상한 안이면 모두 담깁니다(구독자 프로필 여덟 포함 12명).
        assertThat(service.tasters(me, Map.of())).hasSize(12);
    }

    private static UUID profile(String nickname) {
        UUID accountId = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
        return accountId;
    }

    private static void avoid(UUID accountId, String... tagNames) {
        for (String name : tagNames) {
            jdbc.update(
                    "INSERT INTO user_excluded_tags (account_id, tag_id) SELECT ?, tag_id FROM taste_tags WHERE tag_name = ?",
                    accountId,
                    name);
        }
    }

    private static void profileTags(UUID accountId, String... tagNames) {
        for (String name : tagNames) {
            jdbc.update(
                    "INSERT INTO user_profile_tags (account_id, tag_id) SELECT ?, tag_id FROM taste_tags WHERE tag_name = ?",
                    accountId,
                    name);
        }
    }

    /** 무료 구독 한 건(이용 중 회차 포함)을 넣습니다. 맛객 목록의 구독자 수는 이용 중인 구독 관계만 셉니다. */
    private static void subscribe(UUID subscriber, UUID target) {
        UUID subscriptionId = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO user_subscriptions (subscription_id, subscriber_id, target_account_id) VALUES (?, ?, ?)",
                subscriptionId,
                subscriber,
                target);
        jdbc.update(
                """
                INSERT INTO user_subscription_history (subscription_history_id, subscription_id, subscription_type,
                                                       period_st, start_dt)
                VALUES (?, ?, 'FREE', 'ACTIVE', now())
                """,
                UUID.randomUUID(),
                subscriptionId);
    }

    private static TasterModels.TasterView viewOf(List<TasterModels.TasterView> views, UUID taster) {
        return views.stream()
                .filter(item -> item.tasterId().equals(taster.toString()))
                .findFirst()
                .orElseThrow();
    }
}
