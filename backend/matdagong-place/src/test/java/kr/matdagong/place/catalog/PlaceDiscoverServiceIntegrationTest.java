package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.offset;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.profile.AvoidedPlaces;
import kr.matdagong.place.profile.HiddenTasters;
import kr.matdagong.place.profile.TestOperationSettings;
import kr.matdagong.place.profile.TestTasterDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 발견 지도 목록·검색 결과와 지도 핀을 실제 스키마로 확인합니다(PlaceDiscoverService, 2026-12-22 점검 3번): 20곳씩 이어 받기와 끝,
 * 서버가 센 전체 수, 구독 여부·분야·음식 종류·탐색 태그·매장 이용 거르기, 추천순·가까운 순, 내 기록·가려진 맛객·하트·별로·폐업·피하는 조건
 * 빼기, 검색어 글자 그대로 찾기, 핀과 배율별 묶음.
 */
class PlaceDiscoverServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID OTHER = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID HIDDEN = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final UUID SUBSCRIBED = UUID.fromString("44444444-4444-4444-4444-444444444444");
    private static final UUID TRUSTED = UUID.fromString("55555555-5555-5555-5555-555555555555");
    private static final UUID MATCHING = UUID.fromString("66666666-6666-6666-6666-666666666666");

    /** 테스트 가게가 모인 곳(연남동)과 그 둘레 범위입니다. */
    private static final double LATITUDE = 37.566;

    private static final double LONGITUDE = 126.925;

    private PlaceDiscoverService discover;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places, taster_profile_tags");
        discover = service(TestTasterDirectory.empty().withHidden(HIDDEN));
    }

    @Test
    void 목록은_20곳씩_이어_받고_끝이면_다음_위치가_없으며_전체_수는_첫_묶음부터_서버가_센다() {
        for (int index = 0; index < 45; index++)
            record(place("가게" + index, LATITUDE, LONGITUDE + index * 0.0001), OTHER);

        List<String> ids = new ArrayList<>();
        List<Integer> sizes = new ArrayList<>();
        String cursor = null;
        do {
            DiscoverPage page = discover.list(ME, area().cursor(cursor).build());
            assertThat(page.totalCount()).isEqualTo(45);
            sizes.add(page.items().size());
            page.items().forEach(item -> ids.add(item.id()));
            cursor = page.nextCursor();
        } while (cursor != null);

        assertThat(sizes).containsExactly(20, 20, 5);
        assertThat(ids).hasSize(45).doesNotHaveDuplicates();
    }

    @Test
    void 잘못된_이어_볼_위치는_400이다() {
        assertThatThrownBy(() -> discover.list(ME, area().cursor("이상한값").build()))
                .isInstanceOfSatisfying(
                        ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void 검색도_지금_보이는_지도_범위_안에서만_찾고_넓게_보면_넓게_찾으며_퍼센트_밑줄_역슬래시는_글자_그대로다() {
        record(place("국밥집", LATITUDE, LONGITUDE), OTHER);
        record(place("100% 국밥", LATITUDE, LONGITUDE), OTHER);
        record(place("면_식당", LATITUDE, LONGITUDE), OTHER);
        record(place("역슬래시\\분식", LATITUDE, LONGITUDE), OTHER);
        record(place("부산국밥", 35.1, 129.0), OTHER);

        assertThat(names(area().build())).containsExactlyInAnyOrder("국밥집", "100% 국밥", "면_식당", "역슬래시\\분식");
        // 서울을 보고 있으면 부산 국밥집은 찾지 않고(2026-12-22 사용자 지시), 지도를 넓혀 부산까지 보이면 함께 찾습니다.
        assertThat(names(search("국밥"))).containsExactlyInAnyOrder("국밥집", "100% 국밥");
        assertThat(names(
                        new Request().area(34.0, 125.0, 38.5, 130.0).query("국밥").build()))
                .containsExactlyInAnyOrder("국밥집", "100% 국밥", "부산국밥");
        assertThat(names(search("%"))).containsExactly("100% 국밥");
        assertThat(names(search("_"))).containsExactly("면_식당");
        assertThat(names(search("\\"))).containsExactly("역슬래시\\분식");
        // 띄어 쓴 낱말은 이름·분류·주소 어딘가에 모두 있어야 합니다(테스트 가게 주소는 모두 "서울 마포구 연남동 1", 분류 "한식").
        assertThat(names(search("마포구 면_"))).containsExactly("면_식당");
        assertThat(names(search("한식  국밥"))).containsExactlyInAnyOrder("국밥집", "100% 국밥");
        assertThat(names(search("대구 국밥"))).isEmpty();
        // 지도 범위가 없으면 검색어가 있어도 빈 묶음입니다.
        assertThat(discover.list(ME, new Request().build()).items()).isEmpty();
        assertThat(discover.list(ME, new Request().query("국밥").build()).items()).isEmpty();
        assertThat(discover.list(ME, search("국밥")).totalCount()).isEqualTo(2);
    }

    @Test
    void 내_기록_가려진_맛객_나만_보기_기록만_있는_곳과_하트_별로_폐업한_곳은_빼고_수는_다른_맛객_공개_기록만_센다() {
        record(place("내기록만", LATITUDE, LONGITUDE), ME);
        record(place("가린맛객만", LATITUDE, LONGITUDE), HIDDEN);
        privateRecord(place("나만보기만", LATITUDE, LONGITUDE), OTHER);
        UUID liked = place("하트한곳", LATITUDE, LONGITUDE);
        record(liked, OTHER);
        jdbc.update("INSERT INTO user_place_likes (account_id, place_id) VALUES (?, ?)", ME, liked);
        UUID disliked = place("별로였던곳", LATITUDE, LONGITUDE);
        record(disliked, OTHER);
        jdbc.update("INSERT INTO user_place_dislikes (account_id, place_id) VALUES (?, ?)", ME, disliked);
        UUID closed = place("폐업한곳", LATITUDE, LONGITUDE);
        record(closed, OTHER);
        jdbc.update("UPDATE restaurant_places SET closed_at = now() WHERE place_id = ?", closed);
        UUID shared = place("함께간곳", LATITUDE, LONGITUDE);
        record(shared, OTHER);
        record(shared, UUID.randomUUID());
        record(shared, ME);
        record(shared, HIDDEN);
        privateRecord(shared, UUID.randomUUID());

        DiscoverPage page = discover.list(ME, area().build());

        assertThat(page.totalCount()).isOne();
        assertThat(page.items()).singleElement().satisfies(item -> {
            assertThat(item.name()).isEqualTo("함께간곳");
            assertThat(item.recordCount()).isEqualTo(2);
            assertThat(item.lead().tasterId()).isNotIn(ME.toString(), HIDDEN.toString());
            assertThat(item.mine()).isNull();
        });
    }

    @Test
    void 내가_차단한_맛객의_기록은_나에게만_빠진다() {
        record(place("차단맛객만", LATITUDE, LONGITUDE), OTHER);
        UUID shared = place("함께간곳", LATITUDE, LONGITUDE);
        record(shared, OTHER);
        UUID third = UUID.randomUUID();
        record(shared, third);
        PlaceDiscoverService blocking = service(TestTasterDirectory.empty().withBlocked(ME, OTHER));

        DiscoverPage mine = blocking.list(ME, area().build());

        assertThat(mine.items()).singleElement().satisfies(item -> {
            assertThat(item.name()).isEqualTo("함께간곳");
            assertThat(item.recordCount()).isOne();
            assertThat(item.lead().tasterId()).isEqualTo(third.toString());
        });
        // 다른 사람에게는 그대로 보입니다.
        assertThat(blocking.list(third, area().build()).totalCount()).isEqualTo(2);
    }

    @Test
    void 피하고_싶은_조건을_맛객_3명_이상_중_3분의_2_이상이_고른_곳은_빼고_내가_다녀온_곳은_남긴다() {
        discover = service(TestTasterDirectory.empty().withHidden(HIDDEN).withExcluded(ME, "주차 어려움"));
        UUID most = place("주차집", LATITUDE, LONGITUDE);
        condition(record(most, OTHER), "주차 어려움");
        condition(record(most, UUID.randomUUID()), "주차 어려움");
        record(most, UUID.randomUUID());
        UUID few = place("한명만고른주차집", LATITUDE, LONGITUDE);
        condition(record(few, OTHER), "주차 어려움");
        record(few, UUID.randomUUID());
        record(few, UUID.randomUUID());
        UUID visited = place("다녀온주차집", LATITUDE, LONGITUDE);
        for (int index = 0; index < 3; index++) condition(record(visited, UUID.randomUUID()), "주차 어려움");
        jdbc.update(
                "INSERT INTO user_place_visits (account_id, place_id, visit_source) VALUES (?, ?, 'QUICK_SAVE')",
                ME,
                visited);

        assertThat(names(area().build())).containsExactlyInAnyOrder("한명만고른주차집", "다녀온주차집");
        assertThat(discover.list(OTHER, area().build()).totalCount()).isEqualTo(3);
    }

    @Test
    void 맛객_관계를_고르면_그_관계의_기록만으로_거르고_센다() {
        discover = service(TestTasterDirectory.empty().withSubscriptions(ME, SUBSCRIBED));
        UUID both = place("둘다", LATITUDE, LONGITUDE);
        record(both, SUBSCRIBED);
        record(both, OTHER);
        record(place("구독만", LATITUDE, LONGITUDE), SUBSCRIBED);
        record(place("구독안한만", LATITUDE, LONGITUDE), OTHER);

        DiscoverPage subscribed =
                discover.list(ME, area().scope(DiscoverScope.SUBSCRIBED).build());
        assertThat(subscribed.items()).extracting(PlaceSummaryView::name).containsExactlyInAnyOrder("둘다", "구독만");
        assertThat(subscribed.items()).allSatisfy(item -> {
            assertThat(item.recordCount()).isOne();
            assertThat(item.lead().tasterId()).isEqualTo(SUBSCRIBED.toString());
        });
        assertThat(names(area().scope(DiscoverScope.UNSUBSCRIBED).build())).containsExactlyInAnyOrder("둘다", "구독안한만");
        assertThat(discover.list(ME, area().build()).totalCount()).isEqualTo(3);
    }

    @Test
    void 음식_종류는_하나라도_탐색_태그_매장_이용은_기록들이_고른_것을_모두_가진_곳만_남긴다() {
        UUID spread = place("나눠가짐", LATITUDE, LONGITUDE);
        UUID first = record(spread, OTHER);
        tag(first, "국밥·찌개", "CUISINE");
        condition(first, "주차 편리");
        UUID second = record(spread, UUID.randomUUID());
        tag(second, "뷰맛집", "TRAVEL");
        condition(second, "단체석");
        UUID onlyCuisine = place("음식만", LATITUDE, LONGITUDE);
        UUID cuisineRecord = record(onlyCuisine, OTHER);
        tag(cuisineRecord, "국밥·찌개", "CUISINE");
        condition(cuisineRecord, "주차 편리");
        record(place("태그없음", LATITUDE, LONGITUDE), OTHER);
        tag(record(place("일식집", LATITUDE, LONGITUDE), OTHER), "일식", "CUISINE");

        assertThat(names(area().cuisines("국밥·찌개").build())).containsExactlyInAnyOrder("나눠가짐", "음식만");
        // 음식 종류를 여럿 고르면 그중 하나라도 기록된 곳입니다.
        assertThat(names(area().cuisines("국밥·찌개", "일식").build())).containsExactlyInAnyOrder("나눠가짐", "음식만", "일식집");
        assertThat(names(area().cuisines("국밥·찌개", "일식").tags("뷰맛집").build())).containsExactly("나눠가짐");
        assertThat(names(area().conditions("주차 편리").build())).containsExactlyInAnyOrder("나눠가짐", "음식만");
        assertThat(names(area().conditions("주차 편리", "단체석").build())).containsExactly("나눠가짐");
    }

    @Test
    void 분야를_고르면_가게_분류로_식당만_또는_카페_디저트만_남기고_핀도_같다() {
        UUID restaurant = place("국숫집", LATITUDE, LONGITUDE);
        UUID cafe = place("커피집", LATITUDE, LONGITUDE + 0.001, "음식점 > 카페 > 커피전문점");
        UUID bakery = place("빵집", LATITUDE, LONGITUDE + 0.002, "음식점 > 간식 > 제과,베이커리");
        for (UUID placeId : List.of(restaurant, cafe, bakery)) record(placeId, UUID.randomUUID());

        assertThat(names(area().build())).containsExactlyInAnyOrder("국숫집", "커피집", "빵집");
        assertThat(names(area().focus(DiscoverFocus.RESTAURANT).build())).containsExactly("국숫집");
        assertThat(names(area().focus(DiscoverFocus.CAFE_DESSERT).build())).containsExactlyInAnyOrder("커피집", "빵집");
        assertThat(discover.list(ME, area().focus(DiscoverFocus.CAFE_DESSERT).build())
                        .totalCount())
                .isEqualTo(2);
        // 필터 화면의 "N곳 보기"는 목록의 전체 수와 같습니다.
        assertThat(discover.count(ME, area().focus(DiscoverFocus.CAFE_DESSERT).build())
                        .totalCount())
                .isEqualTo(2);
        assertThat(discover.count(ME, area().build()).totalCount()).isEqualTo(3);
        assertThat(discover.pins(
                                ME,
                                area().zoom(3).focus(DiscoverFocus.CAFE_DESSERT).build())
                        .pins())
                .extracting(DiscoverPin::name)
                .containsExactlyInAnyOrder("커피집", "빵집");
    }

    @Test
    void 추천순은_믿고_가는_맛객_구독_취향_맞음_나머지_순이고_같은_단계는_기록_수_다음_가까운_곳이며_가까운_순은_거리만_본다() {
        discover = service(TestTasterDirectory.empty().withSubscriptions(ME, SUBSCRIBED));
        // 취향 %: 나와 취향 태그가 같은 맛객은 100%, 태그가 없는 맛객은 0%입니다. 믿고 가는 맛객은 함께 좋았던 곳이 다섯 곳이라 신뢰 100%입니다.
        profileTag(ME, 1);
        profileTag(MATCHING, 1);
        profileTag(TRUSTED, 1);
        for (int index = 0; index < 5; index++) {
            UUID together = place("함께간곳" + index, 35.1, 129.0);
            jdbc.update("UPDATE restaurant_places SET closed_at = now() WHERE place_id = ?", together);
            jdbc.update(
                    "INSERT INTO taster_trust_places (account_id, place_id, other_account_id, agreed, conflict_count)"
                            + " VALUES (?, ?, ?, true, 0)",
                    ME,
                    together,
                    TRUSTED);
        }
        UUID crowded = place("기록많은곳", LATITUDE, LONGITUDE + 0.004);
        for (int index = 0; index < 3; index++) record(crowded, UUID.randomUUID());
        record(place("가까운곳", LATITUDE, LONGITUDE + 0.001), UUID.randomUUID());
        record(place("먼곳", LATITUDE, LONGITUDE + 0.003), UUID.randomUUID());
        record(place("구독한곳", LATITUDE, LONGITUDE + 0.005), SUBSCRIBED);
        record(place("믿는곳", LATITUDE, LONGITUDE + 0.006), TRUSTED);
        record(place("취향맞는곳", LATITUDE, LONGITUDE + 0.002), MATCHING);

        assertThat(names(area().position().build())).containsExactly("믿는곳", "구독한곳", "취향맞는곳", "기록많은곳", "가까운곳", "먼곳");
        assertThat(names(area().position().sort(DiscoverSort.DISTANCE).build()))
                .containsExactly("가까운곳", "취향맞는곳", "먼곳", "기록많은곳", "구독한곳", "믿는곳");
        // 가까운 순인데 내 위치를 모르면 추천순입니다.
        assertThat(names(area().sort(DiscoverSort.DISTANCE).build())).startsWith("믿는곳", "구독한곳", "취향맞는곳");
        // 가까운 순도 이어 받기가 같은 순서를 이어 갑니다.
        List<String> paged = new ArrayList<>();
        String cursor = null;
        do {
            DiscoverPage page = discover.list(
                    ME,
                    area().position().sort(DiscoverSort.DISTANCE).cursor(cursor).build());
            page.items().forEach(item -> paged.add(item.name()));
            cursor = page.nextCursor();
        } while (cursor != null);
        assertThat(paged).containsExactly("가까운곳", "취향맞는곳", "먼곳", "기록많은곳", "구독한곳", "믿는곳");
    }

    @Test
    void 대표_기록은_믿고_가는_맛객_구독_취향_최신_순이고_핀_하나만_고른_카드도_같은_거르기로_받는다() {
        discover = service(TestTasterDirectory.empty().withSubscriptions(ME, SUBSCRIBED));
        profileTag(ME, 1);
        profileTag(MATCHING, 1);
        UUID placeId = place("여럿", LATITUDE, LONGITUDE);
        record(placeId, OTHER);
        record(placeId, MATCHING);
        record(placeId, SUBSCRIBED);

        DiscoverPage card =
                discover.list(ME, new Request().placeId(placeId.toString()).build());

        assertThat(card.items()).singleElement().satisfies(item -> {
            assertThat(item.lead().tasterId()).isEqualTo(SUBSCRIBED.toString());
            assertThat(item.recordCount()).isEqualTo(3);
        });
        assertThat(discover.list(
                                ME,
                                new Request()
                                        .placeId(placeId.toString())
                                        .scope(DiscoverScope.UNSUBSCRIBED)
                                        .build())
                        .items())
                .singleElement()
                .satisfies(item -> assertThat(item.lead().tasterId()).isEqualTo(MATCHING.toString()));
        assertThat(discover.list(
                                ME,
                                new Request()
                                        .placeId(placeId.toString())
                                        .cuisines("없는태그")
                                        .build())
                        .items())
                .isEmpty();
        assertThat(discover.list(ME, new Request().placeId("not-a-uuid").build())
                        .items())
                .isEmpty();
    }

    @Test
    void 구독한_맛객_수는_대표_맛객과_상관없이_보이는_공개_기록만_세고_얼굴은_가장_나중에_기록한_구독_맛객이다() {
        discover = service(
                TestTasterDirectory.empty().withHidden(HIDDEN).withSubscriptions(ME, SUBSCRIBED, MATCHING, HIDDEN));
        UUID both = place("구독둘", LATITUDE, LONGITUDE);
        record(both, SUBSCRIBED, 3);
        record(both, MATCHING, 1);
        record(both, OTHER, 0);
        record(both, HIDDEN, 0);
        UUID hiddenOnly = place("나만보기", LATITUDE, LONGITUDE);
        record(hiddenOnly, OTHER);
        privateRecord(hiddenOnly, SUBSCRIBED);

        List<PlaceSummaryView> items = discover.list(ME, area().build()).items();

        assertThat(items)
                .filteredOn(item -> item.name().equals("구독둘"))
                .singleElement()
                .satisfies(item -> {
                    assertThat(item.subscribedCount()).isEqualTo(2);
                    assertThat(item.subscribedTasterId()).isEqualTo(MATCHING.toString());
                });
        assertThat(items)
                .filteredOn(item -> item.name().equals("나만보기"))
                .singleElement()
                .satisfies(item -> {
                    assertThat(item.subscribedCount()).isZero();
                    assertThat(item.subscribedTasterId()).isNull();
                });
    }

    @Test
    void 가까이_볼_때_핀이_적으면_모두_핀이고_얼굴은_구독한_맛객이_먼저다() {
        discover = service(TestTasterDirectory.empty().withSubscriptions(ME, SUBSCRIBED));
        UUID both = place("둘다", LATITUDE, LONGITUDE);
        record(both, OTHER, 0);
        record(both, SUBSCRIBED, 5);
        record(place("그밖", LATITUDE + 0.001, LONGITUDE), OTHER);
        record(place("범위밖", 35.1, 129.0), OTHER);

        DiscoverPins pins = discover.pins(ME, area().zoom(3).build());

        assertThat(pins.clusters()).isEmpty();
        assertThat(pins.pins()).hasSize(2);
        assertThat(pins.pins())
                .filteredOn(pin -> pin.id().equals(both.toString()))
                .singleElement()
                .satisfies(pin -> {
                    assertThat(pin.kind()).isEqualTo(PinKind.SUBSCRIBED);
                    assertThat(pin.tasterId()).isEqualTo(SUBSCRIBED.toString());
                    assertThat(pin.tasterName()).isEqualTo("맛객4444");
                    assertThat(pin.trusted()).isFalse();
                });
        assertThat(pins.pins())
                .filteredOn(pin -> !pin.id().equals(both.toString()))
                .singleElement()
                .satisfies(pin -> {
                    assertThat(pin.kind()).isEqualTo(PinKind.OTHER);
                    assertThat(pin.tasterId()).isEqualTo(OTHER.toString());
                });
        // 핀도 목록과 같은 거르기를 씁니다.
        assertThat(discover.pins(
                                ME,
                                area().zoom(3).scope(DiscoverScope.SUBSCRIBED).build())
                        .pins())
                .extracting(DiscoverPin::id)
                .containsExactly(both.toString());
        assertThat(discover.pins(ME, new Request().zoom(3).build()).pins()).isEmpty();
    }

    @Test
    void 핀이_많으면_핀_크기_칸으로_묶고_넓게_보면_모두_묶음이며_어떤_장소도_버리지_않는다() {
        int crowd = MapPinGrid.MAX_PINS + 1;
        for (int index = 0; index < crowd; index++) record(place("모인곳" + index, LATITUDE, LONGITUDE), OTHER);
        UUID alone = place("혼자", LATITUDE + 0.03, LONGITUDE + 0.03);
        record(alone, OTHER);

        DiscoverPins close = discover.pins(ME, area().zoom(3).build());
        assertThat(close.pins()).extracting(DiscoverPin::id).containsExactly(alone.toString());
        assertThat(close.clusters()).singleElement().satisfies(cluster -> {
            assertThat(cluster.count()).isEqualTo(crowd);
            assertThat(cluster.latitude()).isCloseTo(LATITUDE, offset(1e-9));
        });

        DiscoverPins wide =
                discover.pins(ME, area().zoom(MapPinGrid.CLUSTER_LEVEL).build());
        assertThat(wide.pins()).isEmpty();
        assertThat(wide.clusters()).extracting(DiscoverCluster::count).containsExactlyInAnyOrder(crowd, 1);
    }

    private PlaceDiscoverService service(TestTasterDirectory directory) {
        HiddenTasters hidden = new HiddenTasters(directory);
        TestOperationSettings settings = TestOperationSettings.standard();
        return new PlaceDiscoverService(
                jdbc,
                new PlaceSummaryLoader(jdbc, settings, directory, hidden),
                hidden,
                new AvoidedPlaces(directory, settings),
                directory,
                settings);
    }

    private List<String> names(DiscoverRequest request) {
        return discover.list(ME, request).items().stream()
                .map(PlaceSummaryView::name)
                .toList();
    }

    private static Request area() {
        return new Request().area(LATITUDE - 0.05, LONGITUDE - 0.05, LATITUDE + 0.05, LONGITUDE + 0.05);
    }

    /** 서울 연남동 둘레(area)를 보고 있을 때의 검색입니다. */
    private static DiscoverRequest search(String query) {
        return area().query(query).build();
    }

    /** DiscoverRequest 칸이 많아 시험마다 필요한 것만 채우는 도우미입니다. */
    private static final class Request {
        private String query;
        private Double south;
        private Double west;
        private Double north;
        private Double east;
        private DiscoverScope scope;
        private DiscoverFocus focus;
        private List<String> cuisines;
        private List<String> tags;
        private List<String> conditions;
        private DiscoverSort sort;
        private Double latitude;
        private Double longitude;
        private String cursor;
        private String placeId;
        private Integer zoom;

        Request query(String value) {
            query = value;
            return this;
        }

        Request area(double southValue, double westValue, double northValue, double eastValue) {
            south = southValue;
            west = westValue;
            north = northValue;
            east = eastValue;
            return this;
        }

        Request scope(DiscoverScope value) {
            scope = value;
            return this;
        }

        Request focus(DiscoverFocus value) {
            focus = value;
            return this;
        }

        Request cuisines(String... values) {
            cuisines = List.of(values);
            return this;
        }

        Request tags(String... values) {
            tags = List.of(values);
            return this;
        }

        Request conditions(String... values) {
            conditions = List.of(values);
            return this;
        }

        Request sort(DiscoverSort value) {
            sort = value;
            return this;
        }

        /** 내 위치는 테스트 가게가 모인 곳의 서쪽 끝입니다(경도가 클수록 멂). */
        Request position() {
            latitude = LATITUDE;
            longitude = LONGITUDE;
            return this;
        }

        Request cursor(String value) {
            cursor = value;
            return this;
        }

        Request placeId(String value) {
            placeId = value;
            return this;
        }

        Request zoom(int value) {
            zoom = value;
            return this;
        }

        DiscoverRequest build() {
            return new DiscoverRequest(
                    query,
                    south,
                    west,
                    north,
                    east,
                    scope,
                    focus,
                    cuisines,
                    tags,
                    conditions,
                    sort,
                    latitude,
                    longitude,
                    cursor,
                    placeId,
                    zoom);
        }
    }

    private static UUID place(String name, double latitude, double longitude) {
        return place(name, latitude, longitude, "한식");
    }

    private static UUID place(String name, double latitude, double longitude, String category) {
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, ?, ?, ?, '서울 마포구 연남동 1', ?, ?)
                """,
                placeId,
                placeId.toString(),
                name,
                category,
                latitude,
                longitude);
        return placeId;
    }

    private static UUID record(UUID placeId, UUID accountId) {
        return record(placeId, accountId, 0);
    }

    /** daysAgo일 전에 남긴 공개 기록의 ID입니다. */
    private static UUID record(UUID placeId, UUID accountId, int daysAgo) {
        UUID recordId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility, reg_dt)
                VALUES (?, ?, ?, '맛객', '국물이 진하고 맛있어요.', 'PUBLIC', now() - make_interval(days => ?))
                """,
                recordId,
                placeId,
                accountId,
                daysAgo);
        return recordId;
    }

    private static void privateRecord(UUID placeId, UUID accountId) {
        jdbc.update(
                "UPDATE restaurant_records SET visibility = 'PRIVATE' WHERE record_id = ?", record(placeId, accountId));
    }

    private static void tag(UUID recordId, String name, String group) {
        jdbc.update(
                "INSERT INTO restaurant_record_tags (record_id, tag_name, tag_group) VALUES (?, ?, ?)",
                recordId,
                name,
                group);
    }

    private static void condition(UUID recordId, String name) {
        jdbc.update(
                "INSERT INTO restaurant_record_visit_conditions (record_id, condition_name) VALUES (?, ?)",
                recordId,
                name);
    }

    private static void profileTag(UUID accountId, int tagId) {
        jdbc.update(
                "INSERT INTO taster_profile_tags (account_id, tag_id, tag_group) VALUES (?, ?, 'CUISINE')",
                accountId,
                tagId);
    }
}
