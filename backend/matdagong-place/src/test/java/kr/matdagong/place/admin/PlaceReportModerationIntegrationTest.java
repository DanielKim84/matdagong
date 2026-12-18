package kr.matdagong.place.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.admin.PlaceReportModeration.HandledReports;
import kr.matdagong.place.admin.PlaceReportModeration.PlaceEdit;
import kr.matdagong.place.admin.PlaceReportModeration.ReasonCount;
import kr.matdagong.place.admin.PlaceReportModeration.ReportResult;
import kr.matdagong.place.catalog.PlaceUpserts;
import kr.matdagong.place.kakao.KakaoAddressLookup.FoundAddress;
import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;
import kr.matdagong.place.report.PlaceReportModels.PlaceReportReason;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 관리자 "가게 제보"(가게별 묶음, 고친 내용 반영·폐업 표시·반영 안 함, 고친 가게를 카카오 값으로 덮어쓰지 않음)를 실제 스키마로
 * 확인합니다.
 */
class PlaceReportModerationIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");
    private static final UUID FIRST = UUID.fromString("60000000-0000-0000-0000-000000000001");
    private static final UUID SECOND = UUID.fromString("60000000-0000-0000-0000-000000000002");
    private static final UUID TASTER = UUID.fromString("60000000-0000-0000-0000-000000000003");
    private static final UUID PRIVATE_TASTER = UUID.fromString("60000000-0000-0000-0000-000000000004");

    private PlaceReportModeration moderation;
    private UUID ramen;
    private UUID soup;

    @BeforeEach
    void setUp() {
        truncate("admin_action_logs, place_reports, restaurant_records, restaurant_places");
        moderation = new PlaceReportModeration(jdbc);
        ramen = place("2001", "멘야하나비 홍대점", "02-334-9876");
        soup = place("2002", "순대국 명가", null);
    }

    @Test
    void 같은_가게_제보는_한_줄로_묶고_고친_내용을_반영하면_가게_정보가_바뀌고_처리한_목록으로_옮긴다() {
        report(ramen, FIRST, PlaceReportReason.WRONG_PHONE, "02-333-1234로 바뀌었어요.");
        report(ramen, SECOND, PlaceReportReason.WRONG_PHONE, null);
        report(soup, FIRST, PlaceReportReason.CLOSED, null);
        record(ramen, TASTER, "PUBLIC");

        assertThat(moderation.open(ListCursor.OLDEST, 20)).first().satisfies(row -> {
            assertThat(row.placeId()).isEqualTo(ramen);
            assertThat(row.reporters()).isEqualTo(2);
            assertThat(row.reasons()).containsExactly(new ReasonCount(PlaceReportReason.WRONG_PHONE, 2));
        });
        assertThat(moderation.countOpen()).isEqualTo(2);
        assertThat(moderation.detail(ramen).reports()).hasSize(2);
        assertThat(moderation.detail(ramen).kakaoUrl()).isEqualTo("https://place.map.kakao.com/2001");

        FoundAddress found = new FoundAddress("서울 마포구 와우산로21길 31", "서울 마포구 와우산로21길 31", "서울 마포구 서교동 1", 37.55, 126.92);
        HandledReports handled = moderation.apply(ramen, new PlaceEdit("멘야하나비 홍대본점", "02-333-1234"), found, ADMIN);

        assertThat(handled.placeName()).isEqualTo("멘야하나비 홍대본점");
        assertThat(handled.owners()).extracting(owner -> owner.accountId()).containsExactlyInAnyOrder(FIRST, SECOND);
        assertThat(handled.tasters()).containsExactly(TASTER);
        var detail = moderation.detail(ramen);
        assertThat(detail.phone()).isEqualTo("02-333-1234");
        assertThat(detail.address()).isEqualTo("서울 마포구 와우산로21길 31");
        assertThat(jdbc.queryForObject(
                        "SELECT latitude FROM restaurant_places WHERE place_id = ?", Double.class, ramen))
                .isEqualTo(37.55);
        assertThat(moderation.countOpen()).isEqualTo(1);
        assertThat(moderation.handled(ReportResult.APPLIED, ListCursor.NEWEST, "홍대", 20))
                .singleElement()
                .satisfies(row -> assertThat(row.handledBy()).isEqualTo(ADMIN));
        assertStatus(() -> moderation.reject(ramen, ADMIN), HttpStatus.CONFLICT);
    }

    @Test
    void 고친_칸이_없으면_반영할_수_없고_관리자가_고친_가게는_카카오_값으로_덮어쓰지_않는다() {
        report(ramen, FIRST, PlaceReportReason.WRONG_NAME, null);
        assertStatus(
                () -> moderation.apply(ramen, new PlaceEdit("멘야하나비 홍대점", "02-334-9876"), null, ADMIN),
                HttpStatus.BAD_REQUEST);

        moderation.apply(ramen, new PlaceEdit("멘야하나비 본점", "02-334-9876"), null, ADMIN);
        PlaceUpserts.upsert(
                jdbc,
                "KAKAO",
                "2001",
                "음식점 > 일식",
                new PlaceInfo("멘야하나비 홍대점", "서울 마포구 옛주소", 37.0, 126.0, "02-000-0000", null, null, null, true));

        assertThat(moderation.detail(ramen).name()).isEqualTo("멘야하나비 본점");
        assertThat(moderation.detail(ramen).phone()).isEqualTo("02-334-9876");
    }

    @Test
    void 폐업으로_표시하면_되돌릴_수_있고_반영_안_함은_가게를_그대로_둔다() {
        report(soup, FIRST, PlaceReportReason.CLOSED, null);
        report(ramen, SECOND, PlaceReportReason.OTHER, "월요일 휴무예요.");
        record(soup, FIRST, "PUBLIC");
        record(soup, TASTER, "PUBLIC");
        record(soup, PRIVATE_TASTER, "PRIVATE");

        HandledReports closed = moderation.close(soup, ADMIN);
        assertThat(closed.owners()).hasSize(1);
        // 기록한 맛객에게도 알리되(나만 보기 포함), 처리 알림을 받는 제보한 사람은 뺍니다.
        assertThat(closed.tasters()).containsExactlyInAnyOrder(TASTER, PRIVATE_TASTER);
        assertThat(moderation.detail(soup).closedAt()).isNotNull();
        assertThat(moderation.reject(ramen, ADMIN).owners())
                .extracting(owner -> owner.accountId())
                .containsExactly(SECOND);
        assertThat(moderation.detail(ramen).name()).isEqualTo("멘야하나비 홍대점");
        assertThat(moderation.countHandled(ReportResult.REJECTED, null)).isEqualTo(1);

        moderation.reopen(soup, ADMIN);
        assertThat(moderation.detail(soup).closedAt()).isNull();
        assertStatus(() -> moderation.reopen(soup, ADMIN), HttpStatus.CONFLICT);
        assertThat(jdbc.queryForList(
                        "SELECT action_cd FROM admin_action_logs ORDER BY reg_dt, action_cd", String.class))
                .containsExactlyInAnyOrder("PLACE_CLOSE", "PLACE_REPORTS_REJECT", "PLACE_REOPEN");
    }

    private static UUID place(String providerId, String name, String phone) {
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude, provider_phone)
                VALUES (?, ?, ?, '음식점 > 일식', '서울 마포구 서교동 1', 37.556, 126.923, ?)
                """,
                placeId,
                providerId,
                name,
                phone);
        return placeId;
    }

    private static void record(UUID placeId, UUID accountId, String visibility) {
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '맛객', '맛있어요', ?)
                """,
                UUID.randomUUID(),
                placeId,
                accountId,
                visibility);
    }

    private static void report(UUID placeId, UUID accountId, PlaceReportReason reason, String memo) {
        jdbc.update(
                "INSERT INTO place_reports (report_id, place_id, account_id, reason, memo) VALUES (?, ?, ?, ?, ?)",
                UUID.randomUUID(),
                placeId,
                accountId,
                reason.name(),
                memo);
    }

    private static void assertStatus(Runnable action, HttpStatus status) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                        exception.getStatusCode())
                .isEqualTo(status));
    }
}
