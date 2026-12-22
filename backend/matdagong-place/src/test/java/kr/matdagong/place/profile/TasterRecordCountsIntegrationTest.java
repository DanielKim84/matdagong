package kr.matdagong.place.profile;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.module.PlaceDirectory.AreaMatch;
import kr.matdagong.common.module.PlaceDirectory.RecordArea;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 맛객 탭 숫자를 실제 스키마로 확인합니다: 맛객마다의 공개 기록 수·카페 수는 기록이 바뀐 맛객 한 명만(sync) 또는 모두(syncAll) 다시 세어
 * 맛객 목록 집계 표에 적고, 보는 사람마다 달라지는 수(피하는 장소의 기록, 내 주변·내 지역 안 기록)는 요청 때 셉니다.
 */
class TasterRecordCountsIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ME = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID TASTER = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID OTHER = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final UUID HIDDEN = UUID.fromString("44444444-4444-4444-4444-444444444444");
    private static final AreaMatch MAPO = new AreaMatch(List.of("서울", "서울특별시"), List.of("마포구"));

    private TestTasterDirectory directory;
    private TasterRecordCounts counts;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places, user_place_likes, user_place_visits");
        use(TestTasterDirectory.empty().withHidden(HIDDEN));
    }

    private void use(TestTasterDirectory tasters) {
        directory = tasters;
        HiddenTasters hidden = new HiddenTasters(tasters);
        counts = new TasterRecordCounts(
                jdbc, tasters, hidden, new AvoidedPlaces(tasters, TestOperationSettings.standard()));
    }

    @Test
    void 공개_기록_수와_카페_수를_한_명씩_또는_모두_다시_세어_집계_표에_적는다() {
        record(place("연남카페", "음식점 > 카페", "서울 마포구 연남동 1"), TASTER, "PUBLIC");
        UUID soup = record(place("연남국밥", "음식점 > 한식", "서울 마포구 연남동 2"), TASTER, "PUBLIC");
        record(place("비밀집", "음식점 > 한식", "서울 마포구 연남동 3"), TASTER, "PRIVATE");
        record(place("다른집", "음식점 > 디저트카페", "서울 마포구 연남동 4"), OTHER, "PUBLIC");

        counts.sync(TASTER);
        assertThat(directory.recordCounts()).isEqualTo(Map.of(TASTER, new PublicRecordCounts(2, 1)));

        counts.syncAll();
        assertThat(directory.recordCounts())
                .isEqualTo(Map.of(TASTER, new PublicRecordCounts(2, 1), OTHER, new PublicRecordCounts(1, 1)));

        // 기록을 지우면 그 맛객만 다시 세고, 공개 기록이 모두 없어지면 줄이 빠집니다.
        jdbc.update("DELETE FROM restaurant_records WHERE record_id = ?", soup);
        counts.sync(TASTER);
        assertThat(directory.recordCounts()).containsEntry(TASTER, new PublicRecordCounts(1, 1));
        jdbc.update("UPDATE restaurant_records SET visibility = 'PRIVATE' WHERE account_id = ?", OTHER);
        counts.sync(OTHER);
        assertThat(directory.recordCounts()).doesNotContainKey(OTHER);
    }

    @Test
    void 내_주변과_내_지역_안_기록은_나와_가린_맛객을_빼고_센다() {
        record(place("연남카페", "카페", "서울 마포구 연남동 1"), TASTER, "PUBLIC");
        record(place("연남국밥", "한식", "서울특별시 마포구 연남동 2"), TASTER, "PUBLIC");
        UUID busan = place("부산국밥", "한식", "부산 해운대구 우동 1");
        jdbc.update("UPDATE restaurant_places SET latitude = 35.16, longitude = 129.16 WHERE place_id = ?", busan);
        record(busan, TASTER, "PUBLIC");
        record(place("가려진집", "한식", "서울 마포구 연남동 3"), HIDDEN, "PUBLIC");
        record(place("내집", "한식", "서울 마포구 연남동 4"), ME, "PUBLIC");
        record(place("비밀집", "한식", "서울 마포구 연남동 5"), OTHER, "PRIVATE");

        assertThat(counts.scopedRecordCounts(ME, new RecordArea(37.566, 126.925, List.of())))
                .isEqualTo(Map.of(TASTER, 2));
        assertThat(counts.scopedRecordCounts(ME, new RecordArea(null, null, List.of(MAPO))))
                .isEqualTo(Map.of(TASTER, 2));
        // 시·도 아래 이름 없이 시·도만 견줄 수도 있고, 위치·지역이 모두 없으면 세지 않습니다.
        assertThat(counts.scopedRecordCounts(
                        ME, new RecordArea(null, null, List.of(new AreaMatch(List.of("부산", "부산광역시"), List.of())))))
                .isEqualTo(Map.of(TASTER, 1));
        assertThat(counts.scopedRecordCounts(ME, new RecordArea(null, null, List.of())))
                .isEmpty();
    }

    @Test
    void 피하고_싶은_조건으로_빠지는_장소의_기록은_맛객마다_따로_세고_범위_수에서도_뺀다() {
        use(TestTasterDirectory.empty().withHidden(HIDDEN).withExcluded(ME, "노키즈존"));
        UUID avoided = place("노키즈카페", "카페", "서울 마포구 연남동 1");
        condition(record(avoided, TASTER, "PUBLIC"), "노키즈존");
        condition(record(avoided, OTHER, "PUBLIC"), "노키즈존");
        record(avoided, UUID.randomUUID(), "PUBLIC");
        record(place("연남국밥", "한식", "서울 마포구 연남동 2"), TASTER, "PUBLIC");

        assertThat(counts.avoidedRecordCounts(ME)).containsEntry(TASTER, new PublicRecordCounts(1, 1));
        assertThat(counts.avoidedRecordCounts(OTHER)).isEmpty();
        assertThat(counts.scopedRecordCounts(ME, new RecordArea(null, null, List.of(MAPO))))
                .isEqualTo(Map.of(TASTER, 1));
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

    private static UUID record(UUID placeId, UUID accountId, String visibility) {
        UUID recordId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '맛객', '국물이 진하고 맛있어요.', ?)
                """,
                recordId,
                placeId,
                accountId,
                visibility);
        return recordId;
    }

    private static void condition(UUID recordId, String name) {
        jdbc.update(
                "INSERT INTO restaurant_record_visit_conditions (record_id, condition_name) VALUES (?, ?)",
                recordId,
                name);
    }
}
