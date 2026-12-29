package kr.matdagong.place.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 관리자 "태그 관리"·"맛객 신고"가 장소 DB에서 읽고 고치는 값(태그별 기록 수, 태그 이름·분류를 바꿀 때 기록에 남은 태그 맞추기, 가게
 * 이름, 공개 기록 수)을 실제 스키마로 확인합니다.
 */
class PlaceAdminLookupsIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID TASTER = UUID.fromString("61000000-0000-0000-0000-000000000001");
    private static final UUID OTHER = UUID.fromString("61000000-0000-0000-0000-000000000002");

    private PlaceAdminLookups lookups;
    private UUID place;
    private UUID publicRecord;
    private UUID privateRecord;

    @BeforeEach
    void setUp() {
        truncate("restaurant_places");
        lookups = new PlaceAdminLookups(jdbc);
        place = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, '3001', '연남옥', '음식점 > 한식', '서울 마포구 연남동 1', 37.566, 126.925)
                """,
                place);
        publicRecord = record(TASTER, "PUBLIC");
        privateRecord = record(OTHER, "PRIVATE");
    }

    @Test
    void 태그별_기록_수는_취향_태그와_매장_이용_조건을_공개_여부와_상관없이_센다() {
        tag(publicRecord, "한식", "CUISINE");
        tag(privateRecord, "한식", "CUISINE");
        tag(publicRecord, "매콤·얼큰", "TASTE");
        condition(publicRecord, "주차 가능");

        assertThat(lookups.tagRecordCounts())
                .containsOnlyKeys("한식", "매콤·얼큰", "주차 가능")
                .containsEntry("한식", 2)
                .containsEntry("매콤·얼큰", 1)
                .containsEntry("주차 가능", 1);
        assertThat(lookups.tagRecordCount("한식")).isEqualTo(2);
        assertThat(lookups.tagRecordCount("주차 가능")).isEqualTo(1);
        assertThat(lookups.tagRecordCount("없는 태그")).isZero();
    }

    @Test
    void 태그_이름과_분류를_바꾸면_기록에_남은_같은_태그만_함께_바뀐다() {
        tag(publicRecord, "한식", "CUISINE");
        tag(privateRecord, "한식", "CUISINE");
        tag(publicRecord, "매콤·얼큰", "TASTE");

        lookups.changeRecordTags("한식", "한식·백반", TasteTagGroup.TASTE);

        assertThat(jdbc.queryForList(
                        "SELECT tag_name || '/' || tag_group FROM restaurant_record_tags ORDER BY 1", String.class))
                .containsExactly("매콤·얼큰/TASTE", "한식·백반/TASTE", "한식·백반/TASTE");
        assertThat(lookups.tagRecordCount("한식")).isZero();
    }

    @Test
    void 매장_이용_태그_이름을_바꾸면_매장_이용_조건만_바뀌고_같은_이름의_취향_태그는_그대로다() {
        condition(publicRecord, "주차 가능");
        condition(privateRecord, "주차 가능");
        condition(publicRecord, "예약 가능");
        tag(publicRecord, "주차 가능", "MOOD");

        lookups.changeRecordTags("주차 가능", "주차장 있음", TasteTagGroup.VISIT);

        assertThat(jdbc.queryForList(
                        "SELECT condition_name FROM restaurant_record_visit_conditions ORDER BY 1", String.class))
                .containsExactly("예약 가능", "주차장 있음", "주차장 있음");
        assertThat(jdbc.queryForList("SELECT tag_name FROM restaurant_record_tags", String.class))
                .containsExactly("주차 가능");
    }

    @Test
    void 가게_이름은_있는_가게만_돌려주고_공개_기록_수는_공개_기록만_센다() {
        UUID missing = UUID.randomUUID();

        assertThat(lookups.placeNames(List.of(place, missing)))
                .containsOnlyKeys(place)
                .containsEntry(place, "연남옥");
        assertThat(lookups.placeNames(List.of())).isEmpty();
        assertThat(lookups.publicRecordCount(TASTER)).isEqualTo(1);
        assertThat(lookups.publicRecordCount(OTHER)).isZero();
    }

    private UUID record(UUID accountId, String visibility) {
        UUID recordId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '맛객', '국물이 진하고 맛있어요.', ?)
                """,
                recordId,
                place,
                accountId,
                visibility);
        return recordId;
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
}
