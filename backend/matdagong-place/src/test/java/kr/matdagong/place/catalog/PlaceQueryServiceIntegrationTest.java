package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.media.PlacePhotoService;
import kr.matdagong.place.profile.TestHiddenTasters;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 장소 검색어가 글자 그대로 검색되는지, 신고로 가려진 맛객의 기록이 다른 사람에게 빠지는지, 내 별로였던 곳이 내 목록에만
 * 나오는지 실제 스키마로 확인합니다.
 */
class PlaceQueryServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID VIEWER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID HIDDEN = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private PlaceQueryService places;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places");
        places = new PlaceQueryService(
                jdbc, new PlaceViewLoader(jdbc, TestHiddenTasters.none()), TestHiddenTasters.none());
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
        PlaceQueryService hiddenAware = new PlaceQueryService(
                jdbc, new PlaceViewLoader(jdbc, TestHiddenTasters.of(HIDDEN)), TestHiddenTasters.of(HIDDEN));
        UUID onlyHidden = place("가려진집");
        photo(record(onlyHidden, HIDDEN));
        UUID shared = place("함께간집");
        record(shared, HIDDEN);
        record(shared, VIEWER);

        assertThat(hiddenAware.findAll("가려진집", VIEWER)).isEmpty();
        assertThat(hiddenAware.findById(shared.toString(), VIEWER)).hasValueSatisfying(view -> {
            assertThat(view.tasters()).extracting(TasterRecordView::tasterId).containsExactly(VIEWER.toString());
            assertThat(view.recordCount()).isOne();
        });
        // 가려진 본인도 자기 기록 사진을 봅니다. 사진 주소는 가림과 관계없이 열리므로(PlacePhotoService) 고정 주소 그대로입니다.
        assertThat(hiddenAware.findAll("가려진집", HIDDEN)).singleElement().satisfies(view -> {
            assertThat(view.tasters()).extracting(TasterRecordView::tasterId).containsExactly(HIDDEN.toString());
            String photo = view.tasters().get(0).photos().get(0);
            assertThat(photo).matches("^/media/place-record-photos/[0-9a-f-]{36}$");
            UUID photoId = UUID.fromString(photo.substring(photo.lastIndexOf("/") + 1));
            assertThat(new PlacePhotoService(jdbc).findPhoto(photoId)).isPresent();
        });
    }

    @Test
    void 공개_기록이_없는_별로였던_곳은_남긴_사람_목록에만_나오고_가려진_맛객_기록은_빠진다() {
        PlaceQueryService hiddenAware = new PlaceQueryService(
                jdbc, new PlaceViewLoader(jdbc, TestHiddenTasters.of(HIDDEN)), TestHiddenTasters.of(HIDDEN));
        UUID disliked = place("별로집");
        record(disliked, HIDDEN);
        jdbc.update("INSERT INTO user_place_dislikes (account_id, place_id) VALUES (?, ?)", VIEWER, disliked);

        assertThat(hiddenAware.findAll("별로집", VIEWER)).singleElement().satisfies(view -> assertThat(view.tasters())
                .isEmpty());
        assertThat(hiddenAware.findAll("별로집", UUID.randomUUID())).isEmpty();
    }

    private List<String> names(String query) {
        return places.findAll(query, VIEWER).stream().map(PlaceView::name).toList();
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

    private static void photo(UUID recordId) {
        jdbc.update(
                "INSERT INTO restaurant_record_photos (photo_id, record_id, photo_data, mime_type, sort_no) VALUES (?, ?, ?, ?, 1)",
                UUID.randomUUID(),
                recordId,
                new byte[] {1},
                "image/jpeg");
    }
}
