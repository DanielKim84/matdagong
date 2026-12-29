package kr.matdagong.place.mine;

import static kr.matdagong.place.mine.MyPlaceModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.common.time.DayCount;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.place.catalog.MapPinGrid;
import kr.matdagong.place.catalog.PlaceModels.MapArea;
import kr.matdagong.place.catalog.PlaceModels.PlaceSummaryView;
import kr.matdagong.place.catalog.PlaceModels.RecordVisibility;
import kr.matdagong.place.media.PlaceMediaUrls;
import kr.matdagong.place.mine.MyPlaceService.MyPlaceQuery;
import kr.matdagong.place.mine.MyPlaceService.Near;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 내 장소 목록을 서버가 갈래·칩·기간대로 거르고 최근 순으로 20곳씩 나눠 주는지(첫 묶음·다음 묶음·끝), 한 곳 고치기·수·지도 핀·기록
 * 달력·카카오 가게 찾기를 실제 스키마로 확인합니다(2026-12-22 점검 7번).
 */
class MyPlaceServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID OTHER = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private MyPlaceService service;
    private int placeNumber;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places, user_place_likes, user_place_dislikes, user_place_visits, place_quick_drafts,"
                + " user_recent_places");
        service = TestMyPlaces.create(jdbc);
        placeNumber = 0;
    }

    @Test
    void 가볼_곳은_하트한_최근_순으로_20곳씩_나눠_주고_끝에서_멈춘다() {
        List<String> expected = new ArrayList<>();
        for (int index = 0; index < 45; index++) {
            UUID place = place("가게" + index, "음식점 > 한식");
            like(place, 45 - index);
            expected.add(0, place.toString());
        }

        MyPlacePage first = service.list(ME, TestMyPlaces.query(MyPlaceList.WISH));
        MyPlacePage second = service.list(ME, query(MyPlaceList.WISH, first.nextCursor()));
        MyPlacePage third = service.list(ME, query(MyPlaceList.WISH, second.nextCursor()));

        assertThat(first.items()).hasSize(20);
        assertThat(first.totalCount()).isEqualTo(45);
        assertThat(first.allCount()).isEqualTo(45);
        assertThat(second.items()).hasSize(20);
        assertThat(third.items()).hasSize(5);
        assertThat(third.nextCursor()).isNull();
        List<String> ids = new ArrayList<>();
        for (MyPlacePage page : List.of(first, second, third))
            page.items().forEach(item -> ids.add(item.place().id()));
        assertThat(ids).containsExactlyElementsOf(expected);
        assertThat(first.items()).allSatisfy(item -> assertThat(item.category()).isEqualTo(MyPlaceCategory.WISH));
    }

    @Test
    void 한_장소는_내_기록_다녀온_곳_가볼_곳_가운데_한_갈래에만_들고_별로였던_곳은_지도_갈래에서_빠진다() {
        UUID recorded = place("기록집", "음식점 > 한식");
        record(recorded, ME, "PUBLIC", 1);
        visit(recorded, 1);
        UUID visitedAndLiked = place("다녀온집", "음식점 > 한식");
        visit(visitedAndLiked, 2);
        like(visitedAndLiked, 2);
        UUID wish = place("가볼집", "음식점 > 카페");
        like(wish, 3);
        UUID disliked = place("별로집", "음식점 > 한식");
        visit(disliked, 4);
        dislike(disliked, 4);

        assertThat(names(MyPlaceList.RECORD)).containsExactly("기록집");
        assertThat(names(MyPlaceList.TO_RECORD)).containsExactly("다녀온집");
        assertThat(names(MyPlaceList.WISH)).containsExactly("가볼집");
        assertThat(names(MyPlaceList.DISLIKED)).containsExactly("별로집");
        // 전체는 내 기록 → 다녀온 곳 → 가볼 곳 순입니다.
        assertThat(names(MyPlaceList.ALL)).containsExactly("기록집", "다녀온집", "가볼집");
        assertThat(service.counts(ME)).isEqualTo(new MyPlaceCounts(1, 1, 1, 1, 0));
        MyMarks marks = service.marks(ME);
        assertThat(marks.liked()).containsExactlyInAnyOrder(visitedAndLiked.toString(), wish.toString());
        assertThat(marks.visited()).hasSize(3);
        assertThat(marks.disliked()).containsExactly(disliked.toString());
        assertThat(marks.recorded()).containsExactly(recorded.toString());
    }

    @Test
    void 전체_목록은_갈래_순서를_넘어가며_이어_받는다() {
        for (int index = 0; index < 15; index++) record(place("기록" + index, "한식"), ME, "PUBLIC", index);
        for (int index = 0; index < 15; index++) like(place("하트" + index, "한식"), index);

        MyPlacePage first = service.list(ME, TestMyPlaces.query(MyPlaceList.ALL));
        MyPlacePage second = service.list(ME, query(MyPlaceList.ALL, first.nextCursor()));

        assertThat(first.items()).hasSize(20);
        assertThat(first.items().subList(0, 15))
                .allSatisfy(item -> assertThat(item.category()).isEqualTo(MyPlaceCategory.RECORD));
        assertThat(second.items()).hasSize(10).allSatisfy(item -> assertThat(item.category())
                .isEqualTo(MyPlaceCategory.WISH));
        assertThat(second.nextCursor()).isNull();
    }

    @Test
    void 내_위치를_주면_갈래와_상관없이_가까운_곳부터_나오고_이어_받아도_순서가_이어진다() {
        // 갈래 순서(내 기록 → 가볼 곳)와 최근 순서를 일부러 거리와 반대로 둡니다.
        record(place("먼 기록", "한식", 37.60, 127.00), ME, "PUBLIC", 1);
        like(place("가까운 가볼 곳", "한식", 37.501, 127.00), 5);
        like(place("중간 가볼 곳", "한식", 37.55, 127.00), 2);
        Near here = new Near(37.50, 127.00);

        MyPlacePage near = service.list(
                ME, new MyPlaceQuery(MyPlaceList.ALL, null, null, null, null, null, null, here, null, KoreaTime.ZONE));
        assertThat(near.items()).extracting(item -> item.place().name()).containsExactly("가까운 가볼 곳", "중간 가볼 곳", "먼 기록");
        assertThat(near.totalCount()).isEqualTo(3);

        for (int index = 0; index < 25; index++) like(place("줄" + index, "한식", 37.51 + index * 0.001, 127.00), 10);
        MyPlacePage first = service.list(
                ME, new MyPlaceQuery(MyPlaceList.WISH, null, null, null, null, null, null, here, null, KoreaTime.ZONE));
        MyPlacePage second = service.list(
                ME,
                new MyPlaceQuery(
                        MyPlaceList.WISH,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        here,
                        first.nextCursor(),
                        KoreaTime.ZONE));
        assertThat(first.items()).hasSize(20);
        assertThat(first.items().getFirst().place().name()).isEqualTo("가까운 가볼 곳");
        assertThat(second.items()).hasSize(7);
        assertThat(second.items().getLast().place().name()).isEqualTo("중간 가볼 곳");
        assertThat(second.nextCursor()).isNull();
    }

    @Test
    void 지도_범위를_주면_그_안의_내_장소만_나오고_수도_그만큼이다() {
        like(place("안쪽 가볼 곳", "한식", 37.50, 127.00), 1);
        like(place("바깥 가볼 곳", "한식", 37.70, 127.00), 2);
        record(place("안쪽 기록", "한식", 37.51, 127.01), ME, "PUBLIC", 3);

        MyPlacePage inArea = service.list(
                ME,
                new MyPlaceQuery(
                        MyPlaceList.ALL,
                        null,
                        null,
                        null,
                        null,
                        null,
                        MapArea.of(37.49, 126.99, 37.52, 127.02),
                        null,
                        null,
                        KoreaTime.ZONE));

        // 전체 목록 순서(내 기록 → 가볼 곳) 그대로, 범위 밖은 빠집니다.
        assertThat(inArea.items()).extracting(item -> item.place().name()).containsExactly("안쪽 기록", "안쪽 가볼 곳");
        assertThat(inArea.totalCount()).isEqualTo(2);
        assertThat(inArea.allCount()).isEqualTo(3);
    }

    @Test
    void 분류_칩과_공개_범위_칩은_서버가_거르고_칩_수는_칩을_빼고_센다() {
        like(place("국밥", "음식점 > 한식 > 국밥"), 1);
        like(place("라떼", "음식점 > 카페 > 커피전문점"), 2);
        like(place("이름없음", ""), 3);
        record(place("공개", "한식"), ME, "PUBLIC", 1);
        record(place("나만", "한식"), ME, "PRIVATE", 2);

        MyPlacePage cafes = service.list(
                ME, new MyPlaceQuery(MyPlaceList.WISH, "카페", null, null, null, null, null, null, null, KoreaTime.ZONE));
        assertThat(cafes.items()).extracting(item -> item.place().name()).containsExactly("라떼");
        assertThat(cafes.totalCount()).isEqualTo(1);
        assertThat(cafes.allCount()).isEqualTo(3);
        // 칩 순서는 그 분류에서 가장 최근에 하트한 순, 분류가 비면 "맛집"입니다(화면 mainCategory와 같음).
        assertThat(cafes.cuisines()).containsExactly("한식", "카페", "맛집");

        MyPlacePage privates = service.list(
                ME,
                new MyPlaceQuery(
                        MyPlaceList.RECORD,
                        null,
                        RecordVisibility.PRIVATE,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        KoreaTime.ZONE));
        assertThat(privates.items()).extracting(item -> item.place().name()).containsExactly("나만");
        assertThat(privates.publicCount()).isEqualTo(1);
        assertThat(privates.privateCount()).isEqualTo(1);
        assertThat(privates.allCount()).isEqualTo(2);
    }

    @Test
    void 날마다_수는_요청한_시간대로_최근_기간만_세고_한_곳_요청은_그_줄과_수를_준다() {
        UUID today = place("오늘", "한식");
        like(today, 0);
        like(place("어제", "한식"), 0);
        jdbc.update(
                "UPDATE user_place_likes SET reg_dt = now() - INTERVAL '1 day' WHERE place_id = ?", placeIdOf("어제"));
        like(place("오래전", "한식"), 0);
        jdbc.update(
                "UPDATE user_place_likes SET reg_dt = now() - INTERVAL '40 days' WHERE place_id = ?", placeIdOf("오래전"));

        MyPlacePage page = service.list(ME, TestMyPlaces.query(MyPlaceList.WISH));
        assertThat(page.dayCounts()).extracting(DayCount::count).containsExactly(1, 1);
        assertThat(page.dayCounts().getFirst().day()).isEqualTo(LocalDate.now(KoreaTime.ZONE));
        assertThat(page.totalCount()).isEqualTo(3);

        MyPlacePage one = service.list(
                ME,
                new MyPlaceQuery(
                        MyPlaceList.WISH, null, null, null, null, today.toString(), null, null, null, KoreaTime.ZONE));
        assertThat(one.items())
                .singleElement()
                .satisfies(item -> assertThat(item.place().name()).isEqualTo("오늘"));
        assertThat(one.totalCount()).isEqualTo(3);

        // 하트를 풀면 그 곳 한 곳 요청이 비어 화면이 그 줄을 뺍니다.
        jdbc.update("DELETE FROM user_place_likes WHERE place_id = ?", today);
        MyPlacePage removed = service.list(
                ME,
                new MyPlaceQuery(
                        MyPlaceList.WISH, null, null, null, null, today.toString(), null, null, null, KoreaTime.ZONE));
        assertThat(removed.items()).isEmpty();
        assertThat(removed.totalCount()).isEqualTo(2);
    }

    @Test
    void 기록할_곳_줄에는_빠른_저장을_붙이고_빠른_저장한_곳만_따로_볼_수_있다() {
        UUID place = place("빠른집", "한식");
        visit(place, 10);
        jdbc.update(
                """
                INSERT INTO place_quick_drafts (account_id, provider_code, provider_place_id, place_name, category, address,
                    latitude, longitude, reg_dt)
                SELECT ?, provider_code, provider_place_id, place_name, category, address, latitude, longitude, now()
                FROM restaurant_places WHERE place_id = ?
                """,
                ME,
                place);

        visit(place("그냥다녀온집", "한식"), 20);

        assertThat(TestMyPlaces.rows(service, ME, MyPlaceList.TO_RECORD)).hasSize(2);
        // 기록하기 1단계 "빠른 저장한 곳 이어서 쓰기"는 빠른 저장이 있는 다녀온 곳만입니다.
        assertThat(TestMyPlaces.rows(service, ME, MyPlaceList.DRAFTS))
                .singleElement()
                .satisfies(row -> {
                    assertThat(row.draft()).isNotNull();
                    assertThat(row.draft().placeId()).isEqualTo(place.toString());
                    assertThat(Instant.parse(row.at())).isAfter(Instant.now().minus(1, ChronoUnit.MINUTES));
                });
    }

    @Test
    void 최근_본_곳은_기간_안만_최근_순이고_내_기록과_대표_기록을_담는다() {
        UUID older = place("국밥집", "한식");
        UUID newer = place("냉면집", "한식");
        UUID expired = place("지난집", "한식");
        record(older, OTHER, "PUBLIC", 1);
        record(older, ME, "PRIVATE", 1);
        recent(older, "1 minute");
        recent(newer, "0 minute");
        recent(expired, "16 days");

        List<MyPlaceView> rows = TestMyPlaces.rows(service, ME, MyPlaceList.RECENT);
        assertThat(rows).extracting(row -> row.place().name()).containsExactly("냉면집", "국밥집");
        PlaceSummaryView place = rows.get(1).place();
        assertThat(place.lead().tasterId()).isEqualTo(OTHER.toString());
        assertThat(place.mine().visibility()).isEqualTo(RecordVisibility.PRIVATE);
        assertThat(rows.get(1).category()).isEqualTo(MyPlaceCategory.RECORD);
        assertThat(service.counts(ME).recent()).isEqualTo(2);
    }

    @Test
    void 내_지도_핀은_고른_갈래만_묶고_보이는_범위_수와_모든_장소_범위를_준다() {
        record(place("기록집", "한식", 37.50, 127.00), ME, "PRIVATE", 1);
        like(place("하트집", "한식", 37.60, 127.10), 1);

        MyPins all = service.pins(ME, pins(MyMapScope.ALL, 37.0, 126.5, 38.0, 127.5, 37.55, 127.05, 37.65, 127.15));
        assertThat(all.pins()).extracting(MyPin::name).containsExactlyInAnyOrder("기록집", "하트집");
        assertThat(all.pins())
                .filteredOn(pin -> pin.name().equals("기록집"))
                .singleElement()
                .satisfies(pin -> {
                    assertThat(pin.category()).isEqualTo(MyPlaceCategory.RECORD);
                    assertThat(pin.privateRecord()).isTrue();
                });
        assertThat(all.visibleCount()).isEqualTo(1);
        assertThat(all.bounds().south()).isEqualTo(37.50);
        assertThat(all.bounds().north()).isEqualTo(37.60);

        MyPins wish = service.pins(ME, pins(MyMapScope.WISH, 37.0, 126.5, 38.0, 127.5, 37.0, 126.5, 38.0, 127.5));
        assertThat(wish.pins()).extracting(MyPin::name).containsExactly("하트집");

        // 넓게 보면 모두 묶음 마커입니다(발견 지도와 같은 MapPinGrid).
        MyPins wide = service.pins(
                ME,
                new MyPinsRequest(
                        MyMapScope.ALL, 37.0, 126.5, 38.0, 127.5, null, null, null, null, MapPinGrid.CLUSTER_LEVEL));
        assertThat(wide.pins()).isEmpty();
        assertThat(wide.clusters()).extracting(cluster -> cluster.count()).containsOnly(1);
    }

    @Test
    void 기록_달력은_요청한_시간대의_날마다_수와_가장_나중_기록의_첫_사진을_주고_긴_기간은_400이다() {
        UUID older = place("하나", "한식");
        UUID newer = place("둘", "한식");
        record(older, ME, "PUBLIC", 2);
        record(newer, ME, "PUBLIC", 0);
        photo(older, 1);
        photo(newer, 2);
        UUID newerFirst = photo(newer, 1);
        record(place("남의것", "한식"), OTHER, "PUBLIC", 0);
        Instant now = Instant.now();

        // 기준 시각 앞뒤 하루씩이라 두 기록이 자정을 사이에 두고 갈려도 날마다 수의 합은 2이고, 마지막 날의 사진은 나중 기록의 첫 사진입니다.
        List<RecordDay> days = service.recordDays(
                ME, now.minus(1, ChronoUnit.DAYS), now.plus(1, ChronoUnit.DAYS), ZoneId.of("Asia/Seoul"));
        assertThat(days.stream().mapToInt(RecordDay::count).sum()).isEqualTo(2);
        assertThat(days.getLast().photo()).isEqualTo(PlaceMediaUrls.recordPhoto(newerFirst));
        // 사진 없는 기록만 있는 날은 사진이 null입니다.
        jdbc.update("DELETE FROM restaurant_record_photos");
        assertThat(service.recordDays(
                        ME, now.minus(1, ChronoUnit.DAYS), now.plus(1, ChronoUnit.DAYS), ZoneId.of("Asia/Seoul")))
                .allSatisfy(day -> assertThat(day.photo()).isNull());
        assertThatThrownBy(() -> service.recordDays(ME, now.minus(60, ChronoUnit.DAYS), now, KoreaTime.ZONE))
                .isInstanceOfSatisfying(
                        ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void 카카오_가게_찾기는_맛다공에_있는_가게만_내_갈래와_함께_준다() {
        UUID liked = place("하트집", "한식");
        like(liked, 1);
        UUID known = place("남의집", "한식");
        record(known, OTHER, "PUBLIC", 1);

        List<ProviderMatch> matches = service.lookup(
                ME, new ProviderLookupRequest("KAKAO", List.of(providerIdOf(liked), providerIdOf(known), "없는가게")));

        assertThat(matches).hasSize(2);
        assertThat(matches)
                .filteredOn(match -> match.place().id().equals(liked.toString()))
                .singleElement()
                .satisfies(match -> assertThat(match.category()).isEqualTo(MyPlaceCategory.WISH));
        assertThat(matches)
                .filteredOn(match -> match.place().id().equals(known.toString()))
                .singleElement()
                .satisfies(match -> {
                    assertThat(match.category()).isNull();
                    assertThat(match.place().recordCount()).isEqualTo(1);
                });
    }

    @Test
    void 형식이_틀린_이어_볼_위치는_400이다() {
        for (MyPlaceList kind : List.of(MyPlaceList.WISH, MyPlaceList.ALL)) {
            assertThatThrownBy(() -> service.list(ME, query(kind, "엉뚱한값")))
                    .isInstanceOfSatisfying(
                            ResponseStatusException.class,
                            exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        }
    }

    private List<String> names(MyPlaceList kind) {
        return TestMyPlaces.places(service, ME, kind).stream()
                .map(PlaceSummaryView::name)
                .toList();
    }

    private static MyPlaceQuery query(MyPlaceList kind, String cursor) {
        return new MyPlaceQuery(kind, null, null, null, null, null, null, null, cursor, KoreaTime.ZONE);
    }

    private static MyPinsRequest pins(
            MyMapScope scope,
            double south,
            double west,
            double north,
            double east,
            double visibleSouth,
            double visibleWest,
            double visibleNorth,
            double visibleEast) {
        return new MyPinsRequest(
                scope, south, west, north, east, visibleSouth, visibleWest, visibleNorth, visibleEast, 4);
    }

    private UUID place(String name, String category) {
        return place(name, category, 37.566, 126.991);
    }

    private UUID place(String name, String category, double latitude, double longitude) {
        UUID placeId = UUID.randomUUID();
        placeNumber++;
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, ?, ?, ?, '서울 중구 을지로 1', ?, ?)
                """,
                placeId,
                "kakao-" + placeNumber,
                name,
                category,
                latitude,
                longitude);
        return placeId;
    }

    /** minutesAgo분 전에 하트한 것으로 남깁니다(같은 시각이 되지 않게). */
    private static void like(UUID placeId, int minutesAgo) {
        jdbc.update(
                "INSERT INTO user_place_likes (account_id, place_id, reg_dt) VALUES (?, ?, now() - make_interval(mins => ?))",
                ME,
                placeId,
                minutesAgo);
    }

    private static void visit(UUID placeId, int minutesAgo) {
        jdbc.update(
                "INSERT INTO user_place_visits (account_id, place_id, visit_source, reg_dt)"
                        + " VALUES (?, ?, 'QUICK_SAVE', now() - make_interval(mins => ?))",
                ME,
                placeId,
                minutesAgo);
    }

    private static void dislike(UUID placeId, int minutesAgo) {
        jdbc.update(
                "INSERT INTO user_place_dislikes (account_id, place_id, reg_dt) VALUES (?, ?, now() - make_interval(mins => ?))",
                ME,
                placeId,
                minutesAgo);
    }

    private static void record(UUID placeId, UUID accountId, String visibility, int minutesAgo) {
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility, reg_dt)
                VALUES (?, ?, ?, '맛객', '국물이 진하고 맛있어요.', ?, now() - make_interval(mins => ?))
                """,
                UUID.randomUUID(),
                placeId,
                accountId,
                visibility,
                minutesAgo);
    }

    /** 그 가게의 내 기록에 사진 한 장을 넣고 사진 ID를 돌려줍니다. */
    private static UUID photo(UUID placeId, int sortNo) {
        UUID photoId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_record_photos (photo_id, record_id, photo_data, mime_type, sort_no)
                SELECT ?, record_id, ?, ?, ? FROM restaurant_records WHERE place_id = ? AND account_id = ?
                """,
                photoId,
                new byte[] {1},
                "image/jpeg",
                sortNo,
                placeId,
                ME);
        return photoId;
    }

    private static void recent(UUID placeId, String ago) {
        jdbc.update(
                "INSERT INTO user_recent_places (account_id, place_id, viewed_at) VALUES (?, ?, now() - ?::interval)",
                ME,
                placeId,
                ago);
    }

    private static UUID placeIdOf(String name) {
        return jdbc.queryForObject("SELECT place_id FROM restaurant_places WHERE place_name = ?", UUID.class, name);
    }

    private static String providerIdOf(UUID placeId) {
        return jdbc.queryForObject(
                "SELECT provider_place_id FROM restaurant_places WHERE place_id = ?", String.class, placeId);
    }
}
