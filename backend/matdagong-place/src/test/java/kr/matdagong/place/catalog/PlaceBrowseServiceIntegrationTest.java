package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListSlice;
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
 * 화면별로 나눠 받는 장소 조회를 실제 스키마로 확인합니다: 피드는 최신순 10개씩 이어 받고(구독 갈래는 서버가 구한 구독 맛객만), 스토리
 * 줄은 구독한 맛객을 안 본 새 기록이 있는 맛객 먼저 20명씩, 맛객 프로필은 그 맛객 기록만 20곳씩입니다. 모두 목록 줄 모양
 * (PlaceSummaryView)으로 카드의 기록 하나만 담습니다. 가려진 맛객과 내 기록은 피드에서 빠지고, 내가 고른 피하고 싶은 조건을 맛객 3명 이상
 * 중 3분의 2 이상이 고른 장소는 피드 묶음·맛객 프로필에서 빠집니다(맛객 탭 숫자는 profile/TasterRecordCountsIntegrationTest). 끝난
 * 구독이 구독 맛객에서 빠지는 것은 커뮤니티 TasterDirectoryAdapterIntegrationTest가 확인하고, 여기서는 그 결과(구독 맛객 목록)에
 * 없는 맛객이 피드·스토리에 나오지 않는지 봅니다.
 */
class PlaceBrowseServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID TASTER = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID OTHER = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final UUID HIDDEN = UUID.fromString("44444444-4444-4444-4444-444444444444");

    private PlaceBrowseService browse;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places");
        browse = service(TestTasterDirectory.empty().withHidden(HIDDEN));
    }

    private static PlaceBrowseService service(TestTasterDirectory directory) {
        HiddenTasters hidden = new HiddenTasters(directory);
        return new PlaceBrowseService(
                jdbc,
                new PlaceSummaryLoader(jdbc, TestOperationSettings.standard(), directory, hidden),
                hidden,
                new AvoidedPlaces(directory, TestOperationSettings.standard()),
                directory);
    }

    @Test
    void 피드는_최신순_10개씩_이어_받고_내_기록과_가려진_맛객은_뺀다() {
        for (int day = 1; day <= 12; day++) record(place("가게" + day, "한식", "서울 마포구 연남동 1"), TASTER, day);
        record(place("내가게", "한식", "서울 마포구 연남동 2"), ME, 0);
        record(place("가려진가게", "한식", "서울 마포구 연남동 3"), HIDDEN, 0);

        List<String> names = new ArrayList<>();
        List<Integer> sizes = new ArrayList<>();
        String cursor = null;
        do {
            ListSlice<PlaceSummaryView> page = browse.feed(ME, FeedScope.ALL, cursor);
            sizes.add(page.items().size());
            page.items().forEach(item -> names.add(item.name()));
            cursor = page.nextCursor();
        } while (cursor != null);

        assertThat(sizes).containsExactly(10, 2);
        assertThat(names).hasSize(12).startsWith("가게1", "가게2").endsWith("가게12");
        // 구독한 맛객이 없으면 구독 갈래는 비어 있습니다.
        assertThat(browse.feed(ME, FeedScope.SUBSCRIBED, null).items()).isEmpty();
    }

    @Test
    void 피드_구독_갈래는_서버가_구한_구독_맛객의_기록만이고_구독_목록에_없는_맛객은_뺀다() {
        // OTHER는 구독이 끝나 커뮤니티 모듈이 구독 맛객으로 돌려주지 않는 맛객입니다. 가려진 맛객은 구독 중이어도 뺍니다.
        browse = service(TestTasterDirectory.empty().withHidden(HIDDEN).withSubscriptions(ME, TASTER, HIDDEN));
        for (int day = 1; day <= 11; day++) record(place("구독" + day, "한식", "서울 마포구 연남동 1"), TASTER, day);
        record(place("끝난구독", "한식", "서울 마포구 연남동 2"), OTHER, 0);
        record(place("가려진구독", "한식", "서울 마포구 연남동 3"), HIDDEN, 0);

        ListSlice<PlaceSummaryView> first = browse.feed(ME, FeedScope.SUBSCRIBED, null);
        ListSlice<PlaceSummaryView> second = browse.feed(ME, FeedScope.SUBSCRIBED, first.nextCursor());

        assertThat(first.items())
                .hasSize(10)
                .allSatisfy(item -> assertThat(item.lead().tasterId()).isEqualTo(TASTER.toString()));
        assertThat(second.items()).extracting(PlaceSummaryView::name).containsExactly("구독11");
        assertThat(second.nextCursor()).isNull();
        assertThat(browse.feed(ME, FeedScope.ALL, null).items())
                .extracting(PlaceSummaryView::name)
                .startsWith("끝난구독", "구독1")
                .doesNotContain("가려진구독");
    }

    @Test
    void 피하고_싶은_조건은_맛객_3명_이상_중_3분의_2_이상이_고른_장소만_묶음을_자르기_전에_뺀다() {
        browse = service(TestTasterDirectory.empty()
                .withHidden(HIDDEN)
                .withSubscriptions(ME, TASTER)
                .withExcluded(ME, "노키즈존"));
        for (int day = 1; day <= 3; day++) record(place("가게" + day, "한식", "서울 마포구 연남동 1"), TASTER, day);
        // 3명 중 2명이 고른 곳은 뺍니다(가장 최근 기록이라 빼지 않으면 첫 묶음 맨 앞에 들어감).
        UUID most = place("셋중둘노키즈", "한식", "서울 마포구 연남동 2");
        condition(record(most, TASTER, 0), "노키즈존");
        condition(record(most, UUID.randomUUID(), 9), "노키즈존");
        record(most, UUID.randomUUID(), 9);
        // 3명 중 1명만 고른 곳과, 맛객이 1명뿐이라 아직 판단하지 않는 곳은 남깁니다.
        UUID few = place("셋중하나노키즈", "한식", "서울 마포구 연남동 3");
        condition(record(few, TASTER, 4), "노키즈존");
        record(few, UUID.randomUUID(), 9);
        record(few, UUID.randomUUID(), 9);
        condition(record(place("혼자노키즈", "한식", "서울 마포구 연남동 4"), TASTER, 5), "노키즈존");
        // 가린 맛객은 세지 않습니다: 세면 3명 중 2명이지만, 빼고 세면 맛객이 2명뿐입니다.
        UUID hidden = place("가린맛객노키즈", "한식", "서울 마포구 연남동 5");
        record(hidden, TASTER, 6);
        condition(record(hidden, HIDDEN, 9), "노키즈존");
        condition(record(hidden, UUID.randomUUID(), 9), "노키즈존");
        // 하트한 곳은 모두가 골라도 남깁니다.
        UUID liked = place("하트한노키즈집", "한식", "서울 마포구 연남동 6");
        condition(record(liked, TASTER, 7), "노키즈존");
        condition(record(liked, OTHER, 9), "노키즈존");
        condition(record(liked, UUID.randomUUID(), 9), "노키즈존");
        jdbc.update("INSERT INTO user_place_likes (account_id, place_id) VALUES (?, ?)", ME, liked);

        ListSlice<PlaceSummaryView> page = browse.feed(ME, FeedScope.SUBSCRIBED, null);

        assertThat(page.items())
                .extracting(PlaceSummaryView::name)
                .containsExactly("가게1", "가게2", "가게3", "셋중하나노키즈", "혼자노키즈", "가린맛객노키즈", "하트한노키즈집");
        assertThat(page.nextCursor()).isNull();
        assertThat(browse.byTaster(TASTER.toString(), ME, null).items())
                .extracting(PlaceSummaryView::name)
                .containsExactly("가게1", "가게2", "가게3", "셋중하나노키즈", "혼자노키즈", "가린맛객노키즈", "하트한노키즈집");
        // 조건을 고르지 않은 사람에게는 그대로 보입니다.
        assertThat(browse.byTaster(TASTER.toString(), OTHER, null).items())
                .extracting(PlaceSummaryView::name)
                .contains("셋중둘노키즈");
    }

    @Test
    void 스토리_줄은_구독한_맛객을_20명씩_나눠_보내고_구독_목록에_없거나_가려진_맛객은_뺀다() {
        List<UUID> subscribed = new ArrayList<>();
        for (int index = 0; index < 25; index++) {
            UUID taster = UUID.randomUUID();
            subscribed.add(taster);
            // 절반은 기록이 있고(안 본 새 기록), 나머지는 기록이 없어도 줄에 나옵니다.
            if (index % 2 == 0) record(place("스토리" + index, "한식", "서울 마포구 연남동 1"), taster, index % 10);
        }
        subscribed.add(HIDDEN);
        record(place("가려진맛객집", "한식", "서울 마포구 연남동 2"), HIDDEN, 1);
        // OTHER는 구독이 끝나 커뮤니티 모듈이 구독 맛객으로 돌려주지 않는 맛객입니다.
        record(place("끝난구독집", "한식", "서울 마포구 연남동 3"), OTHER, 0);
        browse = service(
                TestTasterDirectory.empty().withHidden(HIDDEN).withSubscriptions(ME, subscribed.toArray(UUID[]::new)));

        List<String> tasterIds = new ArrayList<>();
        List<Integer> sizes = new ArrayList<>();
        String cursor = null;
        do {
            ListSlice<StoryGroupView> page = browse.stories(ME, cursor);
            sizes.add(page.items().size());
            page.items().forEach(group -> tasterIds.add(group.tasterId()));
            cursor = page.nextCursor();
        } while (cursor != null);

        assertThat(sizes).containsExactly(20, 5);
        assertThat(tasterIds)
                .doesNotHaveDuplicates()
                .containsExactlyInAnyOrderElementsOf(
                        subscribed.subList(0, 25).stream().map(UUID::toString).toList())
                .doesNotContain(HIDDEN.toString(), OTHER.toString());
        assertThatThrownBy(() -> browse.stories(ME, "BOGUS"))
                .isInstanceOfSatisfying(ResponseStatusException.class, failure -> assertThat(failure.getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void 스토리_줄은_안_본_새_기록이_있는_맛객_먼저이고_본_기록을_남기면_순서와_넘겨_볼_기록이_바뀐다() {
        UUID fresh = UUID.fromString("55555555-5555-5555-5555-555555555555");
        UUID single = UUID.fromString("66666666-6666-6666-6666-666666666666");
        UUID old = UUID.fromString("77777777-7777-7777-7777-777777777777");
        UUID empty = UUID.fromString("88888888-8888-8888-8888-888888888888");
        UUID emptyRecent = UUID.fromString("99999999-9999-9999-9999-999999999999");
        browse = service(TestTasterDirectory.empty()
                .withHidden(HIDDEN)
                .withSubscriptions(ME, emptyRecent, empty, old, single, fresh));
        UUID newest = place("하루전", "한식", "서울 마포구 연남동 1");
        record(newest, fresh, 1);
        UUID older = place("사흘전", "한식", "서울 마포구 연남동 1");
        record(older, fresh, 3);
        record(place("이틀전", "한식", "서울 마포구 연남동 1"), single, 2);
        for (int day = 20; day <= 24; day++) record(place("옛" + day, "한식", "서울 마포구 연남동 1"), old, day);

        // 안 본 새 기록이 있는 맛객 먼저(넘겨 볼 기록 중 가장 최근 것이 최근인 순), 그다음 최근 세 개를 보여 줄 맛객, 기록 없는 맛객은
        // 맨 뒤에 최근에 구독한 순서로 옵니다.
        List<StoryGroupView> groups = browse.stories(ME, null).items();
        assertThat(groups)
                .extracting(StoryGroupView::tasterId)
                .containsExactly(
                        fresh.toString(), single.toString(), old.toString(), emptyRecent.toString(), empty.toString());
        assertThat(groups.get(0).unseenCount()).isEqualTo(2);
        assertThat(names(groups.get(0))).containsExactly("사흘전", "하루전");
        assertThat(groups.get(2).unseenCount()).isZero();
        assertThat(names(groups.get(2))).containsExactly("옛20", "옛21", "옛22");
        assertThat(groups.get(3).records()).isEmpty();

        // 하루 전 기록을 보면 남은 안 본 기록(사흘 전)이 가장 최근 것이라 이틀 전 기록의 맛객이 앞으로 옵니다.
        browse.markStorySeen(ME, new StorySeenRequest(newest.toString(), fresh.toString()));
        groups = browse.stories(ME, null).items();
        assertThat(groups).extracting(StoryGroupView::tasterId).startsWith(single.toString(), fresh.toString());
        assertThat(groups.get(1).unseenCount()).isEqualTo(1);
        assertThat(names(groups.get(1))).containsExactly("사흘전");

        // 다 보면 최근 기록을 최신부터 보여 주고, 안 본 새 기록이 없는 맛객끼리 가장 최근 기록 순으로 섭니다.
        browse.markStorySeen(ME, new StorySeenRequest(older.toString(), fresh.toString()));
        groups = browse.stories(ME, null).items();
        assertThat(groups)
                .extracting(StoryGroupView::tasterId)
                .startsWith(single.toString(), fresh.toString(), old.toString());
        assertThat(groups.get(1).unseenCount()).isZero();
        assertThat(names(groups.get(1))).containsExactly("하루전", "사흘전");
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM story_seen_records WHERE account_id = ?", Integer.class, ME))
                .isEqualTo(2);
    }

    @Test
    void 스토리_본_기록은_기간_안_공개_기록만_남기고_기간이_지난_줄은_지운다() {
        UUID oldPlace = place("옛집", "한식", "서울 마포구 연남동 1");
        UUID oldRecord = record(oldPlace, TASTER, 20);
        UUID newPlace = place("새집", "한식", "서울 마포구 연남동 1");
        record(newPlace, TASTER, 1);
        // 예전에 기간 안에 봤던 기록의 줄이 남아 있습니다.
        jdbc.update("INSERT INTO story_seen_records (account_id, record_id) VALUES (?, ?)", ME, oldRecord);

        browse.markStorySeen(ME, new StorySeenRequest(oldPlace.toString(), TASTER.toString()));
        browse.markStorySeen(ME, new StorySeenRequest(newPlace.toString(), TASTER.toString()));
        browse.markStorySeen(ME, new StorySeenRequest(newPlace.toString(), TASTER.toString()));
        browse.markStorySeen(ME, new StorySeenRequest("not-a-uuid", TASTER.toString()));

        assertThat(jdbc.queryForList(
                        "SELECT p.place_name FROM story_seen_records seen"
                                + " JOIN restaurant_records r ON r.record_id = seen.record_id"
                                + " JOIN restaurant_places p ON p.place_id = r.place_id WHERE seen.account_id = ?",
                        String.class,
                        ME))
                .containsExactly("새집");
    }

    @Test
    void 피드_카드는_그_기록_하나와_나와_가려진_맛객을_뺀_기록_수만_담는다() {
        UUID shared = place("함께간집", "한식", "서울 마포구 연남동 1");
        record(shared, TASTER, 1);
        record(shared, OTHER, 2);
        record(shared, ME, 3);
        record(shared, HIDDEN, 4);

        ListSlice<PlaceSummaryView> page = browse.feed(ME, FeedScope.ALL, null);

        assertThat(page.items()).hasSize(2);
        assertThat(page.items())
                .extracting(item -> item.lead().tasterId())
                .containsExactly(TASTER.toString(), OTHER.toString());
        assertThat(page.items()).allSatisfy(item -> {
            assertThat(item.recordCount()).isEqualTo(2);
            assertThat(item.mine()).isNull();
            assertThat(item.lead().note()).isEqualTo("국물이 진하고 맛있어요.");
        });
    }

    @Test
    void 카드의_구독_맛객_수는_피드_스토리_맛객_추천_맛집에_모두_붙고_가려진_구독_맛객과_로그인_없는_보기는_뺀다() {
        // 구독은 요청마다 한 번만 읽어 거르기와 카드가 함께 씁니다(PlaceBrowseService → PlaceSummaryLoader).
        browse = service(TestTasterDirectory.empty().withHidden(HIDDEN).withSubscriptions(ME, TASTER, OTHER, HIDDEN));
        UUID shared = place("구독맛객집", "한식", "서울 마포구 연남동 1");
        record(shared, TASTER, 2);
        record(shared, OTHER, 1);
        record(shared, HIDDEN, 0);
        record(place("모르는집", "한식", "서울 마포구 연남동 2"), UUID.randomUUID(), 3);

        // 전체 갈래: 구독한 맛객 둘이 기록한 곳은 2명(가려진 구독 맛객은 빼고), 얼굴은 가장 나중에 기록한 맛객입니다.
        assertThat(browse.feed(ME, FeedScope.ALL, null).items())
                .satisfiesExactly(
                        first -> {
                            assertThat(first.lead().tasterId()).isEqualTo(OTHER.toString());
                            assertThat(first.subscribedCount()).isEqualTo(2);
                            assertThat(first.subscribedTasterId()).isEqualTo(OTHER.toString());
                        },
                        second -> {
                            assertThat(second.lead().tasterId()).isEqualTo(TASTER.toString());
                            assertThat(second.subscribedCount()).isEqualTo(2);
                        },
                        third -> {
                            assertThat(third.name()).isEqualTo("모르는집");
                            assertThat(third.subscribedCount()).isZero();
                            assertThat(third.subscribedTasterId()).isNull();
                        });
        assertThat(browse.feed(ME, FeedScope.SUBSCRIBED, null).items())
                .hasSize(2)
                .allSatisfy(item -> assertThat(item.subscribedCount()).isEqualTo(2));
        assertThat(browse.stories(ME, null).items()).hasSize(2).allSatisfy(group -> assertThat(group.records())
                .singleElement()
                .satisfies(card -> assertThat(card.subscribedCount()).isEqualTo(2)));
        assertThat(browse.byTaster(TASTER.toString(), ME, null).items())
                .singleElement()
                .satisfies(card -> assertThat(card.subscribedCount()).isEqualTo(2));
        // 로그인하지 않은 공개 보기는 구독이 없습니다.
        assertThat(browse.publicByTaster(TASTER.toString(), null).items())
                .singleElement()
                .satisfies(card -> {
                    assertThat(card.subscribedCount()).isZero();
                    assertThat(card.subscribedTasterId()).isNull();
                });
    }

    @Test
    void 맛객_추천_맛집은_최신순_20곳씩_이어_받고_끝이면_다음_위치가_없다() {
        for (int day = 1; day <= 45; day++) record(place("추천" + day, "한식", "서울 마포구 연남동 1"), TASTER, day);

        List<String> names = new ArrayList<>();
        List<Integer> sizes = new ArrayList<>();
        String cursor = null;
        do {
            ListSlice<PlaceSummaryView> page = browse.byTaster(TASTER.toString(), ME, cursor);
            sizes.add(page.items().size());
            page.items().forEach(item -> {
                names.add(item.name());
                assertThat(item.lead().tasterId()).isEqualTo(TASTER.toString());
            });
            cursor = page.nextCursor();
        } while (cursor != null);

        assertThat(sizes).containsExactly(20, 20, 5);
        assertThat(names).hasSize(45).startsWith("추천1", "추천2").endsWith("추천45");
    }

    @Test
    void 맛객_프로필은_그_맛객_공개_기록만_보낸다() {
        UUID mine = place("그맛객집", "한식", "서울 마포구 연남동 1");
        record(mine, TASTER, 1);
        record(place("다른맛객집", "한식", "서울 마포구 연남동 2"), OTHER, 1);

        assertThat(browse.byTaster(TASTER.toString(), ME, null).items())
                .extracting(PlaceSummaryView::name)
                .containsExactly("그맛객집");
        assertThat(browse.byTaster(HIDDEN.toString(), ME, null).items()).isEmpty();
    }

    @Test
    void 로그인_없는_맛객_추천_맛집은_공개_기록만이고_가려진_맛객은_비어_있으며_피하는_조건으로_거르지_않는다() {
        browse = service(TestTasterDirectory.empty().withHidden(HIDDEN).withExcluded(ME, "노키즈존"));
        UUID most = place("셋중둘노키즈", "한식", "서울 마포구 연남동 1");
        condition(record(most, TASTER, 1), "노키즈존");
        condition(record(most, UUID.randomUUID(), 2), "노키즈존");
        record(most, UUID.randomUUID(), 3);
        UUID hiddenToo = place("가린맛객도간집", "한식", "서울 마포구 연남동 2");
        record(hiddenToo, TASTER, 2);
        record(hiddenToo, HIDDEN, 2);
        UUID secret = place("나만보기집", "한식", "서울 마포구 연남동 3");
        jdbc.update(
                "UPDATE restaurant_records SET visibility = 'PRIVATE' WHERE record_id = ?", record(secret, TASTER, 0));
        record(place("가린맛객집", "한식", "서울 마포구 연남동 4"), HIDDEN, 1);

        assertThat(browse.publicByTaster(TASTER.toString(), null).items())
                .satisfiesExactly(first -> assertThat(first.name()).isEqualTo("셋중둘노키즈"), second -> {
                    assertThat(second.name()).isEqualTo("가린맛객도간집");
                    assertThat(second.lead().tasterId()).isEqualTo(TASTER.toString());
                    // 가려진 맛객의 기록은 수에도 들지 않습니다(그 맛객 자신의 기록도 다른 맛객 수에 셈).
                    assertThat(second.recordCount()).isEqualTo(1);
                });
        assertThat(browse.publicByTaster(HIDDEN.toString(), null).items()).isEmpty();
        assertThat(browse.publicByTaster("not-a-uuid", null).items()).isEmpty();
        // 로그인한 사람의 목록은 그대로 그 사람의 피하고 싶은 조건으로 거릅니다.
        assertThat(browse.byTaster(TASTER.toString(), ME, null).items())
                .extracting(PlaceSummaryView::name)
                .containsExactly("가린맛객도간집");
    }

    /** 스토리 줄 맛객 한 명의 넘겨 볼 기록 가게 이름(넘겨 보는 순서). */
    @Test
    void 맛객_맛집_지도는_공개_기록_장소를_범위_안에서_핀으로_넓게_보면_묶음으로_보내고_수와_감싸는_범위를_함께_보낸다() {
        browse = service(TestTasterDirectory.empty().withHidden(HIDDEN));
        UUID near = place("가까운집", "한식", "서울 마포구 연남동 1");
        record(near, TASTER, 1);
        UUID far = place("먼집", "한식", "부산 해운대구 우동 1");
        jdbc.update("UPDATE restaurant_places SET latitude = 35.163, longitude = 129.163 WHERE place_id = ?", far);
        record(far, TASTER, 2);
        UUID secret = place("나만보기집", "한식", "서울 마포구 연남동 3");
        jdbc.update(
                "UPDATE restaurant_records SET visibility = \u0027PRIVATE\u0027 WHERE record_id = ?",
                record(secret, TASTER, 0));
        record(place("남의집", "한식", "서울 마포구 연남동 4"), OTHER, 1);
        record(place("가린맛객집", "한식", "서울 마포구 연남동 5"), HIDDEN, 1);

        // 지도 범위 없이 물으면 핀 없이 수와 모든 장소를 감싸는 범위만 옵니다.
        TasterPins summary = browse.tasterPins(TASTER.toString(), ME, null, null);
        assertThat(summary.pins()).isEmpty();
        assertThat(summary.totalCount()).isEqualTo(2);
        assertThat(summary.bounds()).isEqualTo(new MapArea(35.163, 126.925, 37.566, 129.163));

        // 가까이 보면 범위 안 장소만 핀입니다.
        TasterPins close = browse.tasterPins(TASTER.toString(), ME, new MapArea(37.5, 126.9, 37.6, 127.0), 5);
        assertThat(close.pins()).extracting(TasterPin::name).containsExactly("가까운집");
        assertThat(close.clusters()).isEmpty();
        assertThat(close.totalCount()).isEqualTo(2);

        // 넓게 보면 모두 묶음이고 어떤 장소도 버리지 않습니다.
        TasterPins wide = browse.tasterPins(TASTER.toString(), ME, new MapArea(33, 124, 39, 132), 12);
        assertThat(wide.pins()).isEmpty();
        assertThat(wide.clusters()).extracting(DiscoverCluster::count).containsExactlyInAnyOrder(1, 1);

        // 가려진 맛객·없는 맛객은 비어 있고, 로그인 없이 봐도 같은 공개 기록입니다.
        assertThat(browse.tasterPins(HIDDEN.toString(), ME, null, null).totalCount())
                .isZero();
        assertThat(browse.tasterPins("not-a-uuid", ME, null, null).bounds()).isNull();
        assertThat(browse.tasterPins(TASTER.toString(), null, null, null).totalCount())
                .isEqualTo(2);

        // 내 프로필(보는 사람이 그 맛객)에서는 나만 보기 기록 장소도 지도에 나옵니다.
        assertThat(browse.tasterPins(TASTER.toString(), TASTER, null, null).totalCount())
                .isEqualTo(3);
        assertThat(browse.tasterPins(TASTER.toString(), TASTER, new MapArea(37.5, 126.9, 37.6, 127.0), 5)
                        .pins())
                .extracting(TasterPin::name)
                .containsExactlyInAnyOrder("가까운집", "나만보기집");
    }

    private static List<String> names(StoryGroupView group) {
        return group.records().stream().map(PlaceSummaryView::name).toList();
    }

    private static UUID place(String name, String category, String address) {
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, ?, ?, ?, ?, 37.566, 126.925)
                """,
                placeId,
                placeId.toString(),
                name,
                category,
                address);
        return placeId;
    }

    /** daysAgo일 전에 남긴 공개 기록의 ID입니다. 수가 작을수록 최근입니다. */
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

    private static void condition(UUID recordId, String name) {
        jdbc.update(
                "INSERT INTO restaurant_record_visit_conditions (record_id, condition_name) VALUES (?, ?)",
                recordId,
                name);
    }
}
