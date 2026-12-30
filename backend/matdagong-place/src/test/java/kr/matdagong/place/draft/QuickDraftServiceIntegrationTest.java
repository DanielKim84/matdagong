package kr.matdagong.place.draft;

import static kr.matdagong.place.draft.QuickDraftModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.location.DeviceLocation;
import kr.matdagong.place.location.NearbyPlaceGuard;
import kr.matdagong.place.visit.PlaceVisitService;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 빠른 기록의 중복 확인(내 기록·빠른 기록·보여 줄 가게 이름)이 한 번의 조회로 맞게 나오는지 실제 스키마로 확인합니다. */
class QuickDraftServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID OTHER = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final DeviceLocation NEAR = new DeviceLocation(37.566, 126.991);

    private QuickDraftService drafts;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places, place_quick_drafts");
        drafts = new QuickDraftService(jdbc, new NearbyPlaceGuard(jdbc), new PlaceVisitService(jdbc));
    }

    @Test
    void 내가_기록한_가게는_이미_등록된_곳이라_빠른_저장할_수_없다() {
        UUID placeId = place("1001", "국밥집");
        record(ME, placeId, "PRIVATE");

        assertConflict(
                () -> drafts.saveDraft(ME, request("1001").submittedPlace(), request("1001")),
                QuickDraftService.ALREADY_RECORDED);
    }

    @Test
    void 빠른_저장한_가게는_다시_저장할_수_없고_다른_사람은_저장할_수_있다() {
        drafts.saveDraft(ME, request("1001").submittedPlace(), request("1001"));
        drafts.saveDraft(OTHER, request("1001").submittedPlace(), request("1001"));

        assertConflict(
                () -> drafts.saveDraft(ME, request("1001").submittedPlace(), request("1001")),
                QuickDraftService.ALREADY_SAVED);
    }

    @Test
    void 기록을_저장해_빠른_저장을_빼면_내_것만_지워지고_다녀온_곳은_남는다() {
        String placeId = drafts.saveDraft(ME, request("1001").submittedPlace(), request("1001"))
                .placeId();
        drafts.saveDraft(OTHER, request("1001").submittedPlace(), request("1001"));
        drafts.saveDraft(ME, request("1002").submittedPlace(), request("1002"));

        // 제공자 코드는 대소문자·앞뒤 공백을 정리해 견줍니다(PlaceIdentifiers.providerCode).
        drafts.deleteDraft(ME, " kakao ", "1001");

        assertThat(jdbc.queryForList(
                        "SELECT provider_place_id FROM place_quick_drafts WHERE account_id = ?", String.class, ME))
                .containsExactly("1002");
        assertThat(jdbc.queryForList(
                        "SELECT provider_place_id FROM place_quick_drafts WHERE account_id = ?", String.class, OTHER))
                .containsExactly("1001");
        assertThat(drafts.draftsOf(ME, List.of(UUID.fromString(placeId)))).isEmpty();
        // 다녀온 곳은 기록이 이어받으므로 여기서는 지우지 않습니다(사용자가 지울 때만 discardDraft가 뺌).
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM user_place_visits WHERE account_id = ? AND place_id = ?::uuid",
                        Integer.class,
                        ME,
                        placeId))
                .isEqualTo(1);
        // 없는 빠른 저장을 다시 빼도 그대로이고, 뺀 가게는 다시 빠른 저장할 수 있습니다.
        drafts.deleteDraft(ME, "KAKAO", "1001");
        drafts.saveDraft(ME, request("1001").submittedPlace(), request("1001"));
        assertThat(drafts.draftsOf(ME, List.of(UUID.fromString(placeId)))).containsOnlyKeys(placeId);
    }

    private static QuickPlaceDraftRequest request(String providerPlaceId) {
        return new QuickPlaceDraftRequest(
                "KAKAO", providerPlaceId, "국밥집", "한식", "서울 중구 을지로 1", 37.566, 126.991, null, null, null, null, NEAR);
    }

    private static UUID place(String providerPlaceId, String name) {
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, ?, ?, '한식', '서울 중구 을지로 1', 37.566, 126.991)
                """,
                placeId,
                providerPlaceId,
                name);
        return placeId;
    }

    private static void record(UUID accountId, UUID placeId, String visibility) {
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '맛객', '국물이 진하고 맛있어요.', ?)
                """,
                UUID.randomUUID(),
                placeId,
                accountId,
                visibility);
    }

    private static void assertConflict(ThrowingCallable call, String detail) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
            assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(exception.getReason()).isEqualTo(detail);
        });
    }
}
