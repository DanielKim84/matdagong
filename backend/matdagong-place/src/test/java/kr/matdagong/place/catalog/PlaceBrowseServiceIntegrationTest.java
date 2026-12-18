package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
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

/**
 * 화면별로 나눠 받는 장소 조회를 실제 스키마로 확인합니다: 피드는 최신순 묶음으로 이어 받고, 맛객 프로필은 그 맛객 기록만,
 * 내 지도는 내가 표시한 곳만, 맛객 탭 숫자는 서버가 센 값입니다. 가려진 맛객과 내 기록은 피드·숫자에서 빠지고, 내가 고른 피하고
 * 싶은 조건을 맛객 3명 이상 중 3분의 2 이상이 고른 장소는 피드 묶음·맛객 프로필에서 빠집니다.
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
                new PlaceViewLoader(jdbc, hidden),
                hidden,
                new AvoidedPlaces(jdbc, directory, TestOperationSettings.standard()));
    }

    @Test
    void 피드는_최신순_묶음으로_이어_받고_내_기록과_가려진_맛객은_뺀다() {
        for (int day = 1; day <= 5; day++) record(place("가게" + day, "한식", "서울 마포구 연남동 1"), TASTER, day);
        record(place("내가게", "한식", "서울 마포구 연남동 2"), ME, 0);
        record(place("가려진가게", "한식", "서울 마포구 연남동 3"), HIDDEN, 0);

        List<String> names = new ArrayList<>();
        String before = null;
        do {
            FeedPage page = browse.feed(ME, new FeedRequest(null, before, 2));
            page.items().forEach(item -> names.add(item.place().name()));
            before = page.nextBefore();
        } while (before != null);

        assertThat(names).containsExactly("가게1", "가게2", "가게3", "가게4", "가게5");
        assertThat(browse.feed(ME, new FeedRequest(List.of(OTHER.toString()), null, 10))
                        .items())
                .isEmpty();
        assertThat(browse.feed(ME, new FeedRequest(List.of(), null, 10)).items())
                .isEmpty();
    }

    @Test
    void 피하고_싶은_조건은_맛객_3명_이상_중_3분의_2_이상이_고른_장소만_묶음을_자르기_전에_뺀다() {
        browse = service(TestTasterDirectory.empty().withHidden(HIDDEN).withExcluded(ME, "노키즈존"));
        for (int day = 1; day <= 3; day++) record(place("가게" + day, "한식", "서울 마포구 연남동 1"), TASTER, day);
        // 3명 중 2명이 고른 곳은 뺍니다(가장 최근 기록이라 빼지 않으면 첫 묶음에 들어감).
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

        FeedPage page = browse.feed(ME, new FeedRequest(List.of(TASTER.toString()), null, 3));

        assertThat(page.items()).extracting(item -> item.place().name()).containsExactly("가게1", "가게2", "가게3");
        assertThat(page.nextBefore()).isNotNull();
        assertThat(browse.byTaster(TASTER.toString(), ME))
                .extracting(PlaceView::name)
                .containsExactly("가게1", "가게2", "가게3", "셋중하나노키즈", "혼자노키즈", "가린맛객노키즈", "하트한노키즈집");
        // 조건을 고르지 않은 사람에게는 그대로 보입니다.
        assertThat(browse.byTaster(TASTER.toString(), OTHER))
                .extracting(PlaceView::name)
                .contains("셋중둘노키즈");
    }

    @Test
    void 스토리는_기간_안_기록과_기간과_상관없이_최근_세_개를_보낸다() {
        for (int day = 1; day <= 5; day++) record(place("옛가게" + day, "한식", "서울 마포구 연남동 1"), OTHER, 20 + day);
        record(place("새가게", "한식", "서울 마포구 연남동 2"), TASTER, 1);
        record(place("지난가게", "한식", "서울 마포구 연남동 3"), TASTER, 20);

        List<FeedItem> items = browse.stories(
                ME,
                new StoryRequest(
                        List.of(TASTER.toString(), OTHER.toString()),
                        Instant.now().minus(Duration.ofDays(14)).toString()));

        assertThat(items)
                .extracting(item -> item.place().name())
                .containsExactly("새가게", "지난가게", "옛가게1", "옛가게2", "옛가게3");
    }

    @Test
    void 맛객_프로필은_그_맛객_공개_기록만_내_지도는_내가_표시한_곳만_보낸다() {
        UUID mine = place("그맛객집", "한식", "서울 마포구 연남동 1");
        record(mine, TASTER, 1);
        record(place("다른맛객집", "한식", "서울 마포구 연남동 2"), OTHER, 1);
        UUID liked = place("하트집", "한식", "서울 중구 을지로 1");
        record(liked, OTHER, 2);
        jdbc.update("INSERT INTO user_place_likes (account_id, place_id) VALUES (?, ?)", ME, liked);

        assertThat(browse.byTaster(TASTER.toString(), ME))
                .extracting(PlaceView::name)
                .containsExactly("그맛객집");
        assertThat(browse.byTaster(HIDDEN.toString(), ME)).isEmpty();
        assertThat(browse.marked(ME)).extracting(PlaceView::name).containsExactly("하트집");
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

        assertThat(browse.publicByTaster(TASTER.toString()))
                .satisfiesExactly(first -> assertThat(first.name()).isEqualTo("셋중둘노키즈"), second -> {
                    assertThat(second.name()).isEqualTo("가린맛객도간집");
                    assertThat(second.tasters())
                            .extracting(TasterRecordView::tasterId)
                            .containsExactly(TASTER.toString());
                });
        assertThat(browse.publicByTaster(HIDDEN.toString())).isEmpty();
        assertThat(browse.publicByTaster("not-a-uuid")).isEmpty();
        // 로그인한 사람의 목록은 그대로 그 사람의 피하고 싶은 조건으로 거릅니다.
        assertThat(browse.byTaster(TASTER.toString(), ME))
                .extracting(PlaceView::name)
                .containsExactly("가린맛객도간집");
    }

    @Test
    void 맛객_탭_숫자는_기록_수_카페_수_내_주변_내_지역을_센다() {
        record(place("연남카페", "카페", "서울 마포구 연남동 1"), TASTER, 1);
        record(place("연남국밥", "한식", "서울 마포구 연남동 2"), TASTER, 2);
        UUID busan = place("부산국밥", "한식", "부산 해운대구 우동 1");
        jdbc.update("UPDATE restaurant_places SET latitude = 35.16, longitude = 129.16 WHERE place_id = ?", busan);
        record(busan, TASTER, 3);
        record(place("가려진집", "한식", "서울 마포구 연남동 3"), HIDDEN, 1);

        List<TasterRecordStats> stats =
                browse.tasterStats(ME, 37.566, 126.925, List.of(new AreaMatch(List.of("서울", "서울특별시"), List.of("마포구"))));

        assertThat(stats).singleElement().isEqualTo(new TasterRecordStats(TASTER.toString(), 3, 1, 2, 2));
        // 위치·지역을 모르면 그 숫자는 0이고, 시·도 아래 이름 없이 시·도만 견줄 수도 있습니다.
        assertThat(browse.tasterStats(ME, null, null, List.of()))
                .singleElement()
                .isEqualTo(new TasterRecordStats(TASTER.toString(), 3, 1, 0, 0));
        assertThat(browse.tasterStats(ME, null, null, List.of(new AreaMatch(List.of("부산", "부산광역시"), null))))
                .singleElement()
                .isEqualTo(new TasterRecordStats(TASTER.toString(), 3, 1, 0, 1));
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
