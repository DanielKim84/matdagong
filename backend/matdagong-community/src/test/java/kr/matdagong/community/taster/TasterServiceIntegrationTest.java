package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.module.PlaceDirectory.TrustStats;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.taster.TasterService.Viewer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/**
 * 맛객 목록을 실제 스키마로 확인합니다: 서버가 SQL로 취향 %·신뢰 %·등급(운영 설정 기준)·기록 수·분야를 계산하고, 맛객 탭은 기록 있는
 * 맛객 중에서 조건대로 거르고 정렬해 20명씩 이어 주며(전체 수 포함), 화면에 보이는 맛객만 묻기와 공개 보기는 요청한 맛객만 순서대로
 * 줍니다. 가려진 맛객과 나는 맛객 탭에서 빠집니다.
 */
class TasterServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private final Map<OperationSetting, Integer> numbers = new EnumMap<>(OperationSetting.class);
    private TasterService service;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_subscriptions, user_notifications, taster_moderations");
        numbers.putAll(Map.of(
                OperationSetting.TASTER_CAFE_PERCENT, 50,
                OperationSetting.TRUST_EXPERIENCE_WEIGHT, 50,
                OperationSetting.TRUST_TAG_WEIGHT, 30,
                OperationSetting.TRUST_TASTE_WEIGHT, 20,
                OperationSetting.TRUST_MIN_SHARED_PLACES, 5,
                OperationSetting.TRUST_TRUSTED_PERCENT, 80,
                OperationSetting.TRUST_DIFFERENT_PERCENT, 10));
        OperationSettings settings = new OperationSettings() {
            @Override
            public int number(OperationSetting setting) {
                return numbers.get(setting);
            }

            @Override
            public String text(OperationSetting setting) {
                return "";
            }
        };
        service = new TasterService(jdbc, settings);
    }

    @Test
    void 일치율은_내가_고른_분류별_겹친_비율_평균이다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        // 음식 종류 2개 중 1개, 맛·특징 1개 중 1개, 카페·디저트 1개 중 0개가 겹칩니다. 피하고 싶은 조건은 셈에 넣지 않습니다.
        profileTags(me, "한식", "일식", "매콤·얼큰", "커피 맛집");
        avoid(me, "주차 어려움");
        profileTags(taster, "한식", "매콤·얼큰");

        TasterView view = one(viewer(me), taster);

        // (1/2 + 1/1 + 0/1) / 3
        assertThat(view.matchScore()).isEqualTo(50);
        assertThat(view.trustScore()).isNull();
        assertThat(view.trustLevel()).isNull();
        assertThat(one(viewer(me), profile("겹침없음")).matchScore()).isZero();
    }

    @Test
    void 같은_맛집_경험이_있으면_운영_설정_비중으로_취향_일치와_합쳐_신뢰와_등급을_붙인다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        profileTags(me, "한식");
        profileTags(taster, "한식");
        Viewer trusting = new Viewer(me, Map.of(taster, new TrustStats(taster, 6, 4, 50)), Map.of());

        // (50 × 60 + 30 × 50 + 20 × 100) / 100 = 65, 함께 다녀온 곳 10곳이라 등급을 매깁니다.
        TasterView view = one(trusting, taster);
        assertThat(view.trustScore()).isEqualTo(65);
        assertThat(view.trustLevel()).isEqualTo(TrustLevel.NORMAL);

        // 관리자가 기준을 바꾸면 같은 재료로 등급이 바뀝니다.
        numbers.put(OperationSetting.TRUST_TRUSTED_PERCENT, 60);
        assertThat(one(trusting, taster).trustLevel()).isEqualTo(TrustLevel.TRUSTED);
        numbers.put(OperationSetting.TRUST_MIN_SHARED_PLACES, 11);
        assertThat(one(trusting, taster).trustLevel()).isEqualTo(TrustLevel.LEARNING);
        numbers.put(OperationSetting.TRUST_EXPERIENCE_WEIGHT, 100);
        numbers.put(OperationSetting.TRUST_TAG_WEIGHT, 0);
        numbers.put(OperationSetting.TRUST_TASTE_WEIGHT, 0);
        assertThat(one(trusting, taster).trustScore()).isEqualTo(60);
    }

    @Test
    void 비교할_취향이_없거나_같은_맛집_태그가_없으면_그_비중을_빼고_신뢰를_낸다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        profileTags(taster, "한식");

        TasterView view = one(new Viewer(me, Map.of(taster, new TrustStats(taster, 10, 0, null)), Map.of()), taster);

        assertThat(view.matchScore()).isNull();
        assertThat(view.trustScore()).isEqualTo(100);
        assertThat(view.trustLevel()).isEqualTo(TrustLevel.TRUSTED);
        assertThat(one(new Viewer(me, Map.of(taster, new TrustStats(taster, 0, 6, null)), Map.of()), taster)
                        .trustLevel())
                .isEqualTo(TrustLevel.DIFFERENT);
    }

    @Test
    void 카페_디저트_맛객_비율을_운영_설정에서_올리면_그_비율을_넘어야_한쪽_분야가_된다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        // 카페 기록이 5곳 중 3곳(60%)입니다.
        records(taster, 5, 3);
        assertThat(one(viewer(me), taster).kind()).isEqualTo(TasterKind.CAFE_DESSERT);

        numbers.put(OperationSetting.TASTER_CAFE_PERCENT, 70);

        // 카페 60%·식당 40% 모두 70%를 넘지 않아 둘 다입니다.
        assertThat(one(viewer(me), taster).kind()).isEqualTo(TasterKind.BOTH);
        jdbc.update("UPDATE taster_record_stats SET public_cafe_count = 1 WHERE account_id = ?", taster);
        assertThat(one(viewer(me), taster).kind()).isEqualTo(TasterKind.RESTAURANT);
    }

    @Test
    void 기록_수와_분야는_집계_표에서_보는_사람이_피하는_장소의_기록을_뺀_값이다() {
        UUID me = profile("나");
        UUID taster = profile("맛객");
        records(taster, 4, 2);

        assertThat(one(viewer(me), taster)).satisfies(view -> {
            assertThat(view.recordCount()).isEqualTo(4);
            assertThat(view.kind()).isEqualTo(TasterKind.BOTH);
        });
        Viewer avoiding = new Viewer(me, Map.of(), Map.of(taster, new PublicRecordCounts(1, 1)));
        assertThat(one(avoiding, taster)).satisfies(view -> {
            assertThat(view.recordCount()).isEqualTo(3);
            assertThat(view.kind()).isEqualTo(TasterKind.RESTAURANT);
        });
        // 기록이 없는 맛객도 화면에 보이면 물을 수 있고, 기록 0곳·분야 없음입니다.
        assertThat(one(viewer(me), profile("새맛객"))).satisfies(view -> {
            assertThat(view.recordCount()).isZero();
            assertThat(view.kind()).isNull();
        });
    }

    @Test
    void 보이는_맛객만_묻기와_공개_보기는_요청한_순서대로_주고_가려진_맛객과_없는_계정은_뺀다() {
        UUID me = profile("나");
        UUID first = profile("첫맛객");
        UUID second = profile("둘맛객");
        UUID hidden = profile("가린맛객");
        profileTags(me, "한식");
        profileTags(first, "한식");
        hide(hidden);
        List<UUID> asked = List.of(second, UUID.randomUUID(), hidden, first, second);

        assertThat(service.tasters(viewer(me), asked))
                .extracting(TasterView::tasterId)
                .containsExactly(second.toString(), first.toString());
        List<TasterView> views = service.publicTasters(asked);
        assertThat(views).extracting(TasterView::tasterId).containsExactly(second.toString(), first.toString());
        assertThat(views.get(1)).satisfies(view -> {
            assertThat(view.tasterName()).isEqualTo("첫맛객");
            assertThat(view.profileTags()).containsExactly("한식");
            assertThat(view.matchScore()).isNull();
            assertThat(view.trustScore()).isNull();
            assertThat(view.trustLevel()).isNull();
        });
        assertThat(service.taster(viewer(me), first)).isPresent();
        assertThat(service.taster(viewer(me), hidden)).isEmpty();
        assertThat(service.publicTasters(List.of())).isEmpty();
    }

    @Test
    void 맛객_탭은_기록_있는_맛객만_스무_명씩_이어_주고_전체_수를_준다() {
        UUID me = profile("나");
        records(me, 3, 0);
        UUID hidden = profile("가린맛객");
        records(hidden, 9, 0);
        hide(hidden);
        profile("기록없는맛객");
        List<String> expected = new ArrayList<>();
        for (int index = 0; index < 45; index++) {
            UUID taster = profile("맛객" + index);
            records(taster, index + 1, 0);
            expected.addFirst(taster.toString());
        }

        List<String> seen = new ArrayList<>();
        List<Integer> sizes = new ArrayList<>();
        String cursor = null;
        do {
            BrowsePage page =
                    service.browse(viewer(me), request(TasterSort.RECORDS, null, null, null, cursor), Map.of());
            assertThat(page.totalCount()).isEqualTo(45);
            page.items().forEach(view -> seen.add(view.tasterId()));
            sizes.add(page.items().size());
            cursor = page.nextCursor();
        } while (cursor != null);

        // 기록 많은 순으로 20 · 20 · 5명이고, 나·가린 맛객·기록 없는 맛객은 빠집니다.
        assertThat(sizes).containsExactly(20, 20, 5);
        assertThat(seen).isEqualTo(expected);
        assertThatThrownBy(() ->
                        service.browse(viewer(me), request(TasterSort.TASTE, null, null, null, "1,2,x"), Map.of()))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void 추천순은_믿고_가는_맛객_신뢰_취향_순이고_입맛_다름은_맨_뒤다() {
        UUID me = profile("나");
        profileTags(me, "한식");
        UUID trusted = profile("믿는맛객");
        UUID settled = profile("쌓인맛객");
        UUID taste = profile("취향맛객");
        UUID plain = profile("그냥맛객");
        UUID different = profile("다른맛객");
        UUID learning = profile("배우는맛객");
        for (UUID taster : List.of(trusted, settled, taste, plain, different, learning)) records(taster, 1, 0);
        profileTags(taste, "한식");
        subscribe(profile("구독자"), plain);
        Viewer viewer = new Viewer(
                me,
                Map.of(
                        trusted, new TrustStats(trusted, 10, 0, 100),
                        settled, new TrustStats(settled, 4, 4, null),
                        different, new TrustStats(different, 0, 10, null),
                        learning, new TrustStats(learning, 1, 0, null)),
                Map.of());

        BrowsePage page = service.browse(viewer, request(null, null, null, null, null), Map.of());

        // 배우는맛객은 신뢰가 쌓이지 않아 취향 %(0)로 서고, 취향이 같으면 구독자가 많은 쪽이 앞입니다.
        assertThat(page.items())
                .extracting(TasterView::tasterName)
                .containsExactly("믿는맛객", "쌓인맛객", "취향맛객", "그냥맛객", "배우는맛객", "다른맛객");
    }

    @Test
    void 큰_추천_카드의_맛객이_첫_묶음_밖이면_그_한_명만_따로_읽고_내_주변_기록_수도_붙인다() {
        UUID me = profile("나");
        // 구독한 맛객 21명이 기록 수로 앞서, 구독하지 않은 한 명은 첫 묶음(20명) 밖입니다.
        for (int index = 0; index < 21; index++) {
            UUID subscribed = profile("구독" + index);
            records(subscribed, 30 - index, 0);
            subscribePaid(me, subscribed);
        }
        UUID stranger = profile("아직안구독");
        records(stranger, 1, 0);
        Map<UUID, Integer> scopeCounts = new HashMap<>(Map.of(stranger, 1));
        jdbc.queryForList("SELECT account_id FROM user_profiles WHERE nickname LIKE '구독%'", UUID.class)
                .forEach(id -> scopeCounts.put(id, 2));
        BrowseRequest nearby = new BrowseRequest(
                TasterSort.RECORDS, null, TasterScope.NEARBY, null, null, 37.5, 126.9, List.of(), null, null);

        BrowsePage page = service.browse(viewer(me), nearby, scopeCounts);

        assertThat(page.items()).hasSize(20).extracting(TasterView::tasterName).doesNotContain("아직안구독");
        assertThat(page.nextCursor()).isNotNull();
        assertThat(page.featured().tasterName()).isEqualTo("아직안구독");
        assertThat(page.featured().scopeRecordCount()).isEqualTo(1);
        // 이어 받는 묶음에는 추천 카드를 다시 싣지 않습니다.
        BrowseRequest next = new BrowseRequest(
                TasterSort.RECORDS,
                null,
                TasterScope.NEARBY,
                null,
                null,
                37.5,
                126.9,
                List.of(),
                null,
                page.nextCursor());
        assertThat(service.browse(viewer(me), next, scopeCounts).featured()).isNull();
    }

    @Test
    void 큰_추천_카드의_맛객은_같은_순서에서_아직_구독하지_않은_맛객_가운데_맨_앞이다() {
        UUID me = profile("나");
        UUID first = profile("구독한일등");
        UUID second = profile("이등");
        UUID third = profile("삼등");
        records(first, 3, 0);
        records(second, 2, 0);
        records(third, 1, 0);
        subscribe(me, first);
        BrowseRequest byRecords = request(TasterSort.RECORDS, null, null, null, null);

        // 목록은 구독한 맛객도 제 순서대로 담고, 추천 카드에는 구독하지 않은 맛객 가운데 맨 앞을 따로 알려 줍니다.
        BrowsePage page = service.browse(viewer(me), byRecords, Map.of());
        assertThat(page.items()).extracting(TasterView::tasterName).containsExactly("구독한일등", "이등", "삼등");
        assertThat(page.featured().tasterName()).isEqualTo("이등");

        // "구독 중"만 보거나 검색할 때는 추천할 사람이 없습니다.
        BrowseRequest subscribedOnly = new BrowseRequest(
                TasterSort.RECORDS, null, null, SubscriptionFilter.SUBSCRIBED, null, null, null, null, null, null);
        assertThat(service.browse(viewer(me), subscribedOnly, Map.of()).featured())
                .isNull();
        BrowseRequest searching = new BrowseRequest(null, null, null, null, "이등", null, null, null, null, null);
        assertThat(service.browse(viewer(me), searching, Map.of()).featured()).isNull();
        // 조건에 드는 맛객이 구독한 맛객뿐이어도 없습니다(카페·디저트 분야에는 구독한 일등만 있음).
        jdbc.update("UPDATE taster_record_stats SET public_cafe_count = 3 WHERE account_id = ?", first);
        BrowseRequest cafes = request(TasterSort.RECORDS, TasterFocus.CAFE_DESSERT, null, null, null);
        assertThat(service.browse(viewer(me), cafes, Map.of()).items())
                .extracting(TasterView::tasterName)
                .containsExactly("구독한일등");
        assertThat(service.browse(viewer(me), cafes, Map.of()).featured()).isNull();
    }

    @Test
    void 취향이_겹치거나_믿고_가는_맛객만_고르면_구독하지_않은_그_맛객만_추천순으로_준다() {
        UUID me = profile("나");
        profileTags(me, "한식");
        UUID trusted = profile("믿는맛객");
        UUID taste = profile("취향맛객");
        UUID subscribedTaste = profile("구독한취향맛객");
        UUID settled = profile("쌓인맛객");
        UUID plain = profile("그냥맛객");
        UUID noRecords = profile("기록없는취향맛객");
        for (UUID taster : List.of(trusted, taste, subscribedTaste, settled, plain)) records(taster, 1, 0);
        profileTags(taste, "한식");
        profileTags(subscribedTaste, "한식");
        profileTags(noRecords, "한식");
        subscribe(me, subscribedTaste);
        Viewer viewer = new Viewer(
                me,
                Map.of(
                        trusted, new TrustStats(trusted, 10, 0, 100),
                        settled, new TrustStats(settled, 4, 4, null)),
                Map.of());
        BrowseRequest picks = new BrowseRequest(
                null, null, null, SubscriptionFilter.UNSUBSCRIBED, null, null, null, null, true, null);

        // 신뢰만 쌓이고 믿고 가는 등급이 아닌 맛객·취향도 신뢰도 없는 맛객·기록 없는 맛객·구독한 맛객은 빠집니다.
        BrowsePage page = service.browse(viewer, picks, Map.of());
        assertThat(page.items()).extracting(TasterView::tasterName).containsExactly("믿는맛객", "취향맛객");
        assertThat(page.totalCount()).isEqualTo(2);
        // 겹치는 맛객이 없으면 빈 목록이라 화면이 그 칸을 숨깁니다.
        assertThat(service.browse(viewer(profile("취향없는나")), picks, Map.of()).items())
                .isEmpty();
    }

    @Test
    void 분야_지역_구독_여부로_거르고_내_주변_내_지역은_범위_안_기록_수를_쓴다() {
        UUID me = profile("나");
        UUID cafe = profile("카페맛객");
        UUID food = profile("식당맛객");
        UUID both = profile("반반맛객");
        UUID traveler = profile("여행맛객");
        records(cafe, 3, 3);
        records(food, 3, 0);
        records(both, 2, 1);
        records(traveler, 1, 0);
        region(food, "LOCAL", "서울특별시 마포구 연남동");
        region(both, "LOCAL", "서울특별시");
        region(traveler, "TRAVEL");
        subscribe(me, food);
        AreaRequest mapo = new AreaRequest(List.of("서울", "서울특별시"), List.of("마포구"));

        assertThat(names(request(TasterSort.SUBSCRIBERS, TasterFocus.CAFE_DESSERT, null, null, null), Map.of()))
                .containsExactlyInAnyOrder("카페맛객", "반반맛객");
        assertThat(names(request(null, null, TasterScope.TRAVEL, null, null), Map.of()))
                .containsExactly("여행맛객");
        // 내 지역: 지역 안에 기록이 있거나(카페맛객) 활동 지역이 겹치는(연남동은 마포구 안, 서울은 마포구를 품음) 맛객입니다.
        BrowseRequest myArea = new BrowseRequest(
                TasterSort.RECORDS, null, TasterScope.MY_AREA, null, null, null, null, List.of(mapo), null, null);
        BrowsePage area = service.browse(viewer(me), myArea, Map.of(cafe, 1));
        assertThat(area.items()).extracting(TasterView::tasterName).containsExactly("카페맛객", "식당맛객", "반반맛객");
        assertThat(area.items().getFirst().scopeRecordCount()).isEqualTo(1);
        assertThat(area.hasTravelers()).isTrue();
        BrowseRequest nearby =
                new BrowseRequest(null, null, TasterScope.NEARBY, null, null, 37.5, 126.9, List.of(), null, null);
        assertThat(service.browse(viewer(me), nearby, Map.of(traveler, 2)).items())
                .extracting(TasterView::tasterName)
                .containsExactly("여행맛객");
        assertThat(names(request(null, null, null, SubscriptionFilter.SUBSCRIBED, null), Map.of()))
                .containsExactly("식당맛객");
        assertThat(names(request(null, null, null, SubscriptionFilter.UNSUBSCRIBED, null), Map.of()))
                .containsExactlyInAnyOrder("카페맛객", "반반맛객", "여행맛객");
    }

    @Test
    void 회차가_끝난_구독은_예약_작업이_정리하기_전이어도_구독자_수와_구독_거르기에서_빠진다() {
        UUID me = profile("나");
        UUID ended = profile("끝난구독맛객");
        UUID current = profile("구독중맛객");
        records(ended, 1, 0);
        records(current, 1, 0);
        // 끝난 회차는 이어 갈 구독(기본 자동 연장)이어도 봐주는 2시간(SubscriptionQueries.RENEWAL_GRACE)이 지난 것으로 둡니다.
        // 무료 구독은 한 사람이 하나뿐이라, 끝난 쪽을 먼저 유료로 바꾸고 무료 구독을 넣습니다.
        subscribe(me, ended);
        jdbc.update("UPDATE user_subscriptions SET subscription_type = 'PAID' WHERE target_account_id = ?", ended);
        jdbc.update(
                """
                UPDATE user_subscription_history SET subscription_type = 'PAID', term_months = 1, price_amt = 0,
                       start_dt = now() - INTERVAL '2 months', end_dt = now() - INTERVAL '3 hours'
                WHERE subscription_id = (SELECT subscription_id FROM user_subscriptions WHERE target_account_id = ?)
                """,
                ended);
        subscribe(me, current);

        assertThat(names(request(null, null, null, SubscriptionFilter.SUBSCRIBED, null), Map.of()))
                .containsExactly("구독중맛객");
        assertThat(service.tasters(viewer(me), List.of(ended, current)))
                .extracting(TasterView::tasterName, TasterView::subscriberCount)
                .containsExactlyInAnyOrder(tuple("끝난구독맛객", 0), tuple("구독중맛객", 1));
    }

    @Test
    void 검색은_닉네임_소개_지역_태그에서_찾고_닉네임이_맞는_맛객이_먼저다() {
        UUID me = profile("나");
        UUID byName = profile("서울국밥");
        UUID byRegion = profile("동네맛객");
        UUID byTag = profile("태그맛객");
        profile("서울새맛객");
        records(byName, 1, 0);
        records(byRegion, 1, 0);
        records(byTag, 1, 0);
        region(byRegion, "BOTH", "충청북도");
        profileTags(byTag, "국밥·찌개");
        profileTags(byRegion, "한식");
        profileTags(me, "한식");

        BrowsePage found = service.browse(viewer(me), search("국밥"), Map.of());
        assertThat(found.items()).extracting(TasterView::tasterName).containsExactly("서울국밥", "태그맛객");
        assertThat(found.totalCount()).isEqualTo(2);
        // 시·도만 고른 지역은 짧은 이름(충북)으로, 활동 범위는 카드 이름표(여행)로도 찾습니다. 기록 없는 맛객은 찾지 않습니다.
        assertThat(service.browse(viewer(me), search("충북 여행"), Map.of()).items())
                .extracting(TasterView::tasterName)
                .containsExactly("동네맛객");
        assertThat(service.browse(viewer(me), search("서울"), Map.of()).items())
                .extracting(TasterView::tasterName)
                .containsExactly("서울국밥");
        assertThat(service.browse(viewer(me), search("100%"), Map.of()).items()).isEmpty();
    }

    private List<String> names(BrowseRequest request, Map<UUID, Integer> scopeCounts) {
        UUID me = jdbc.queryForObject("SELECT account_id FROM user_profiles WHERE nickname = '나'", UUID.class);
        return service.browse(viewer(me), request, scopeCounts).items().stream()
                .map(TasterView::tasterName)
                .toList();
    }

    private TasterView one(Viewer viewer, UUID taster) {
        return service.taster(viewer, taster).orElseThrow();
    }

    private static Viewer viewer(UUID me) {
        return new Viewer(me, Map.of(), Map.of());
    }

    private static BrowseRequest request(
            TasterSort sort, TasterFocus focus, TasterScope scope, SubscriptionFilter subscription, String cursor) {
        return new BrowseRequest(sort, focus, scope, subscription, null, null, null, null, null, cursor);
    }

    private static BrowseRequest search(String query) {
        return new BrowseRequest(null, null, null, null, query, null, null, null, null, null);
    }

    private static UUID profile(String nickname) {
        UUID accountId = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
        return accountId;
    }

    private static void region(UUID accountId, String scope, String... regions) {
        jdbc.update(
                "UPDATE user_profiles SET activity_scope = ?, activity_regions = ? WHERE account_id = ?",
                scope,
                regions,
                accountId);
    }

    /** 장소 모듈이 적어 두는 공개 기록 수 집계(taster_record_stats)를 넣습니다. */
    private static void records(UUID accountId, int recordCount, int cafeCount) {
        jdbc.update(
                "INSERT INTO taster_record_stats (account_id, public_record_count, public_cafe_count) VALUES (?, ?, ?)",
                accountId,
                recordCount,
                cafeCount);
    }

    private static void hide(UUID accountId) {
        jdbc.update("INSERT INTO taster_moderations (account_id, hidden_at) VALUES (?, now())", accountId);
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

    /** 유료 1개월 구독 한 건(이용 중 회차 포함)을 넣습니다. 무료 구독은 한 사람이 한 맛객만 할 수 있어 여러 맛객을 구독할 때 씁니다. */
    private static void subscribePaid(UUID subscriber, UUID target) {
        UUID subscriptionId = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO user_subscriptions (subscription_id, subscriber_id, target_account_id, subscription_type)"
                        + " VALUES (?, ?, ?, 'PAID')",
                subscriptionId,
                subscriber,
                target);
        jdbc.update(
                """
                INSERT INTO user_subscription_history (subscription_history_id, subscription_id, subscription_type,
                                                       term_months, period_st, start_dt, end_dt)
                VALUES (?, ?, 'PAID', 1, 'ACTIVE', now(), now() + INTERVAL '1 month')
                """,
                UUID.randomUUID(),
                subscriptionId);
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
}
