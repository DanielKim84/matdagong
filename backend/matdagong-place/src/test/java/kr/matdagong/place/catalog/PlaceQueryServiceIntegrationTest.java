package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.media.PlacePhotoService;
import kr.matdagong.place.profile.AvoidedPlaces;
import kr.matdagong.place.profile.HiddenTasters;
import kr.matdagong.place.profile.TestOperationSettings;
import kr.matdagong.place.profile.TestTasterDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 장소 검색어가 글자 그대로 검색되는지, 신고로 가려진 맛객의 기록이 다른 사람에게 빠지는지, 내 별로였던 곳이 내 목록에만
 * 나오는지, 검색어가 없으면 보이는 지도 범위 안만 나오는지, 피하고 싶은 조건을 맛객 대부분이 고른 장소가 빠지는지, 로그인 없는 공개 상세가 공개 기록만 담는지 실제 스키마로 확인합니다.
 */
class PlaceQueryServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID VIEWER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID HIDDEN = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private PlaceQueryService places;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places");
        places = service(TestTasterDirectory.empty());
        publicPlace("국밥집");
        publicPlace("100% 국밥");
        publicPlace("면_식당");
        publicPlace("역슬래시\\분식");
    }

    @Test
    void 검색어의_퍼센트와_밑줄과_역슬래시는_글자_그대로_찾는다() {
        assertThat(names("%")).containsExactly("100% 국밥");
        assertThat(names("_")).containsExactly("면_식당");
        assertThat(names("\\")).containsExactly("역슬래시\\분식");
        assertThat(names("면_")).containsExactly("면_식당");
    }

    @Test
    void 일반_검색어는_예전처럼_이름의_일부로_찾는다() {
        assertThat(names("국밥")).containsExactlyInAnyOrder("국밥집", "100% 국밥");
    }

    @Test
    void 띄어_쓴_검색어는_단어마다_이름_분류_주소_어딘가에_모두_맞는_곳을_찾는다() {
        // 예시 가게는 모두 분류 "한식" · 주소 "서울 중구 을지로 1"입니다.
        assertThat(names("서울 국밥")).containsExactlyInAnyOrder("국밥집", "100% 국밥");
        assertThat(names("한식  면_")).containsExactly("면_식당");
        assertThat(names("부산 국밥")).isEmpty();
    }

    @Test
    void 가려진_맛객의_기록은_다른_사람에게_빠지고_본인에게만_보인다() {
        PlaceQueryService hiddenAware = service(TestTasterDirectory.empty().withHidden(HIDDEN));
        UUID onlyHidden = place("가려진집");
        photo(record(onlyHidden, HIDDEN));
        UUID shared = place("함께간집");
        record(shared, HIDDEN);
        record(shared, VIEWER);

        assertThat(hiddenAware.search("가려진집", null, VIEWER)).isEmpty();
        assertThat(hiddenAware.findById(shared.toString(), VIEWER)).hasValueSatisfying(view -> {
            assertThat(view.tasters()).extracting(TasterRecordView::tasterId).containsExactly(VIEWER.toString());
            assertThat(view.recordCount()).isOne();
        });
        // 가려진 본인도 자기 기록 사진을 봅니다. 사진 주소는 가림과 관계없이 열리므로(PlacePhotoService) 고정 주소 그대로입니다.
        assertThat(hiddenAware.search("가려진집", null, HIDDEN)).singleElement().satisfies(view -> {
            assertThat(view.tasters()).extracting(TasterRecordView::tasterId).containsExactly(HIDDEN.toString());
            String photo = view.tasters().get(0).photos().get(0);
            assertThat(photo).matches("^/media/place-record-photos/[0-9a-f-]{36}$");
            UUID photoId = UUID.fromString(photo.substring(photo.lastIndexOf("/") + 1));
            assertThat(new PlacePhotoService(jdbc).findPhoto(photoId)).isPresent();
        });
    }

    @Test
    void 공개_기록이_없는_별로였던_곳은_남긴_사람_목록에만_나오고_가려진_맛객_기록은_빠진다() {
        PlaceQueryService hiddenAware = service(TestTasterDirectory.empty().withHidden(HIDDEN));
        UUID disliked = place("별로집");
        record(disliked, HIDDEN);
        jdbc.update("INSERT INTO user_place_dislikes (account_id, place_id) VALUES (?, ?)", VIEWER, disliked);

        assertThat(hiddenAware.search("별로집", null, VIEWER)).singleElement().satisfies(view -> assertThat(view.tasters())
                .isEmpty());
        assertThat(hiddenAware.search("별로집", null, UUID.randomUUID())).isEmpty();
    }

    @Test
    void 검색어가_없으면_보이는_지도_범위_안만_보내고_범위도_없으면_비어_있다() {
        UUID far = place("부산집");
        record(far, VIEWER);
        jdbc.update("UPDATE restaurant_places SET latitude = 35.1, longitude = 129.0 WHERE place_id = ?", far);

        assertThat(places.search(null, MapArea.of(37.5, 126.9, 37.6, 127.1), VIEWER))
                .extracting(PlaceView::name)
                .containsExactlyInAnyOrder("국밥집", "100% 국밥", "면_식당", "역슬래시\\분식");
        assertThat(places.search(null, MapArea.of(35.0, 128.9, 35.2, 129.1), VIEWER))
                .extracting(PlaceView::name)
                .containsExactly("부산집");
        assertThat(places.search(" ", null, VIEWER)).isEmpty();
        // 검색어가 있으면 범위와 상관없이 찾습니다.
        assertThat(places.search("부산집", MapArea.of(37.5, 126.9, 37.6, 127.1), VIEWER))
                .extracting(PlaceView::name)
                .containsExactly("부산집");
    }

    @Test
    void 피하고_싶은_조건은_3분의_2_이상이_고른_장소만_검색에서_빠지고_내가_기록하거나_다녀온_곳은_남는다() {
        PlaceQueryService avoiding = service(TestTasterDirectory.empty().withExcluded(VIEWER, "주차 어려움"));
        UUID other = UUID.randomUUID();
        UUID most = place("주차집");
        condition(record(most, other), "주차 어려움");
        condition(record(most, UUID.randomUUID()), "주차 어려움");
        record(most, UUID.randomUUID());
        UUID few = place("한명만고른주차집");
        condition(record(few, other), "주차 어려움");
        record(few, UUID.randomUUID());
        record(few, UUID.randomUUID());
        UUID mine = place("내가남긴주차집");
        for (int i = 0; i < 3; i++) condition(record(mine, i == 0 ? other : UUID.randomUUID()), "주차 어려움");
        record(mine, VIEWER);
        UUID visited = place("다녀온주차집");
        for (int i = 0; i < 3; i++) condition(record(visited, i == 0 ? other : UUID.randomUUID()), "주차 어려움");
        jdbc.update(
                "INSERT INTO user_place_visits (account_id, place_id, visit_source) VALUES (?, ?, 'QUICK_SAVE')",
                VIEWER,
                visited);

        assertThat(avoiding.search("주차집", null, VIEWER))
                .extracting(PlaceView::name)
                .containsExactlyInAnyOrder("한명만고른주차집", "내가남긴주차집", "다녀온주차집");
        assertThat(avoiding.search("주차집", null, other)).hasSize(4);
    }

    @Test
    void 로그인_없는_공개_상세는_공개_기록만_담고_가려진_맛객을_빼며_볼_기록이_없으면_비어_있다() {
        PlaceQueryService hiddenAware = service(TestTasterDirectory.empty().withHidden(HIDDEN));
        UUID other = UUID.randomUUID();
        UUID shared = place("함께간집");
        record(shared, other);
        privateRecord(shared, VIEWER);
        record(shared, HIDDEN);
        UUID onlyPrivate = place("나만보기집");
        privateRecord(onlyPrivate, VIEWER);
        UUID onlyHidden = place("가려진맛객집");
        record(onlyHidden, HIDDEN);
        UUID onlyLiked = place("하트만한집");
        jdbc.update("INSERT INTO user_place_likes (account_id, place_id) VALUES (?, ?)", VIEWER, onlyLiked);

        assertThat(hiddenAware.findPublicById(shared.toString())).hasValueSatisfying(view -> {
            assertThat(view.tasters()).extracting(TasterRecordView::tasterId).containsExactly(other.toString());
            assertThat(view.tasters()).extracting(TasterRecordView::visibility).containsOnly(RecordVisibility.PUBLIC);
            assertThat(view.recordCount()).isOne();
        });
        assertThat(hiddenAware.findPublicById(onlyPrivate.toString())).isEmpty();
        assertThat(hiddenAware.findPublicById(onlyHidden.toString())).isEmpty();
        assertThat(hiddenAware.findPublicById(onlyLiked.toString())).isEmpty();
        assertThat(hiddenAware.findPublicById("not-a-uuid")).isEmpty();
        assertThat(hiddenAware.findPublicById(UUID.randomUUID().toString())).isEmpty();
        // 로그인한 상세는 그대로입니다: 내 나만 보기 기록과 기록 없는 장소도 열립니다.
        assertThat(hiddenAware.findById(shared.toString(), VIEWER))
                .hasValueSatisfying(view -> assertThat(view.tasters())
                        .extracting(TasterRecordView::tasterId)
                        .containsExactlyInAnyOrder(other.toString(), VIEWER.toString()));
        assertThat(hiddenAware.findById(onlyLiked.toString(), VIEWER)).isPresent();
    }

    private PlaceQueryService service(TestTasterDirectory directory) {
        HiddenTasters hidden = new HiddenTasters(directory);
        return new PlaceQueryService(
                jdbc,
                new PlaceViewLoader(jdbc, hidden),
                hidden,
                new AvoidedPlaces(jdbc, directory, TestOperationSettings.standard()));
    }

    private List<String> names(String query) {
        return places.search(query, null, VIEWER).stream().map(PlaceView::name).toList();
    }

    private static void publicPlace(String name) {
        record(place(name), VIEWER);
    }

    private static UUID place(String name) {
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, ?, ?, '한식', '서울 중구 을지로 1', 37.566, 126.991)
                """,
                placeId,
                placeId.toString(),
                name);
        return placeId;
    }

    private static UUID record(UUID placeId, UUID accountId) {
        UUID recordId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '첫맛객', '국물이 진하고 맛있어요.', 'PUBLIC')
                """,
                recordId,
                placeId,
                accountId);
        return recordId;
    }

    private static void privateRecord(UUID placeId, UUID accountId) {
        jdbc.update(
                "UPDATE restaurant_records SET visibility = 'PRIVATE' WHERE record_id = ?", record(placeId, accountId));
    }

    private static void condition(UUID recordId, String name) {
        jdbc.update(
                "INSERT INTO restaurant_record_visit_conditions (record_id, condition_name) VALUES (?, ?)",
                recordId,
                name);
    }

    private static void photo(UUID recordId) {
        jdbc.update(
                "INSERT INTO restaurant_record_photos (photo_id, record_id, photo_data, mime_type, sort_no) VALUES (?, ?, ?, ?, 1)",
                UUID.randomUUID(),
                recordId,
                new byte[] {1},
                "image/jpeg");
    }
}
