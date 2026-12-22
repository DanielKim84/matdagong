package kr.matdagong.place.wish;

import static kr.matdagong.place.wish.WishModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.catalog.PlaceQueryService;
import kr.matdagong.place.catalog.PlaceViewLoader;
import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;
import kr.matdagong.place.like.PlaceLikeService;
import kr.matdagong.place.location.NearbyPlaceGuard;
import kr.matdagong.place.mine.MyPlaceService;
import kr.matdagong.place.mine.TestMyPlaces;
import kr.matdagong.place.profile.TestHiddenTasters;
import kr.matdagong.place.trust.TasteTrustService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 맛객 기록이 없는 가게도 가볼 곳으로 저장되고, 저장한 사람에게만 보이는지 실제 스키마로 확인합니다. */
class WishServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final WishPlaceRequest JEJU = new WishPlaceRequest(
            "KAKAO",
            "kakao-jeju-1",
            "제주 고기국수",
            "음식점 > 한식 > 국수",
            "제주 제주시 연동 1",
            33.489,
            126.498,
            null,
            null,
            "제주 제주시 연동 1",
            null);

    private PlaceQueryService places;
    private PlaceLikeService likes;
    private WishService wishes;

    private MyPlaceService mine;

    @BeforeEach
    void setUp() {
        mine = TestMyPlaces.create(jdbc);
        truncate("restaurant_places, user_place_likes, user_place_dislikes, user_place_visits");
        places = new PlaceQueryService(jdbc, new PlaceViewLoader(jdbc, TestHiddenTasters.none()));
        likes = new PlaceLikeService(jdbc, new NearbyPlaceGuard(jdbc), new TasteTrustService(jdbc));
        wishes = new WishService(jdbc, places, likes);
    }

    @Test
    void 기록이_없는_먼_지역_가게도_가볼_곳으로_저장되고_나에게만_보인다() {
        var saved = wishes.save(ME, verified(), JEJU);

        assertThat(saved.name()).isEqualTo("제주 고기국수");
        assertThat(saved.tasters()).isEmpty();
        assertThat(mine.marks(ME).liked()).containsExactly(saved.id());
        // 기록이 없어도 상세는 열립니다(가볼 곳은 내 지도에서만 보이고, 발견에는 기록 있는 곳만 나옴).
        assertThat(places.findById(saved.id(), ME))
                .hasValueSatisfying(view -> assertThat(view.tasters()).isEmpty());
    }

    @Test
    void 같은_가게를_다시_저장해도_하트는_하나만_남는다() {
        var saved = wishes.save(ME, verified(), JEJU);

        var again = wishes.save(ME, verified(), JEJU);

        assertThat(again.id()).isEqualTo(saved.id());
        assertThat(mine.marks(ME).liked()).containsExactly(saved.id());
    }

    @Test
    void 별로였던_가게를_가볼_곳으로_저장하면_별로였어요_표시를_지운다() {
        var saved = wishes.save(ME, verified(), JEJU);
        jdbc.update("DELETE FROM user_place_likes");
        jdbc.update("INSERT INTO user_place_dislikes (account_id, place_id) VALUES (?, ?::uuid)", ME, saved.id());

        wishes.save(ME, verified(), JEJU);

        assertThat(mine.marks(ME).liked()).containsExactly(saved.id());
        assertThat(mine.marks(ME).disliked()).isEmpty();
    }

    @Test
    void 내_기록이_있는_가게는_하트하지_않는다() {
        var saved = wishes.save(ME, verified(), JEJU);
        jdbc.update("DELETE FROM user_place_likes");
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?::uuid, ?, '나', '국물이 진하고 맛있어요.', 'PRIVATE')
                """,
                UUID.randomUUID(),
                saved.id(),
                ME);

        wishes.save(ME, verified(), JEJU);

        assertThat(mine.marks(ME).liked()).isEmpty();
    }

    private static PlaceInfo verified() {
        return new PlaceInfo("제주 고기국수", "제주 제주시 연동 1", 33.489, 126.498, null, null, "제주 제주시 연동 1", null, true);
    }
}
