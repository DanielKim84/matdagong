package kr.matdagong.place.report;

import static kr.matdagong.place.report.PlaceReportModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import kr.matdagong.common.module.RecordNotifier.MenuReportKind;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 맛집 정보 제보(기본 정보는 관리자에게, 메뉴·가격은 맛객에게)의 중복 방지와 입력 확인을 실제 스키마로 검증합니다. */
class PlaceReportServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID FIRST = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID TASTER = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID TASTER2 = UUID.fromString("33333333-3333-3333-3333-333333333333");

    private PlaceReportService reports;
    private String placeId;

    @BeforeEach
    void setUp() {
        truncate("place_reports, restaurant_record_menus, restaurant_records, restaurant_places");
        reports = new PlaceReportService(jdbc);
        placeId = UUID.randomUUID().toString();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?::uuid, '1001', '국밥집', '한식', '서울 중구 을지로 1', 37.566, 126.991)
                """,
                placeId);
    }

    @Test
    void 맛집_정보_제보는_같은_이유로_거듭_보내도_한_건이고_새_설명이_있으면_설명만_바꾸며_없는_장소나_설명_없는_기타는_받지_않는다() {
        var first = report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.CLOSED, " 문 닫았어요 ", null));
        var again = report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.CLOSED, null, null));
        reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PHONE, null, null));
        var withNewMemo =
                report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PHONE, "번호가 바뀌었어요", null));

        assertThat(first.duplicate()).isFalse();
        assertThat(again.duplicate()).isTrue();
        assertThat(again.memoUpdated()).isFalse();
        assertThat(withNewMemo.duplicate()).isTrue();
        assertThat(withNewMemo.memoUpdated()).isTrue();
        assertThat(jdbc.queryForObject("SELECT memo FROM place_reports WHERE reason = 'WRONG_PHONE'", String.class))
                .isEqualTo("번호가 바뀌었어요");
        assertThat(jdbc.queryForObject("SELECT memo FROM place_reports WHERE reason = 'CLOSED'", String.class))
                .isEqualTo("문 닫았어요");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM place_reports", Integer.class))
                .isEqualTo(2);
        for (String missingPlace : new String[] {UUID.randomUUID().toString(), "없는-ID"}) {
            assertThatThrownBy(() -> reports.report(
                            FIRST, missingPlace, new PlaceReportRequest(PlaceReportReason.CLOSED, null, null)))
                    .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode())
                            .isEqualTo(HttpStatus.NOT_FOUND));
        }
        assertThatThrownBy(() ->
                        reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.OTHER, " ", null)))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void 메뉴_가격_제보는_관리자를_거치지_않고_맛객에게_보낼_알림을_만들고_같은_제보는_한_번만_알리며_내_기록이나_메뉴_없는_기록은_받지_않는다() {
        UUID recordId = record(TASTER, "PUBLIC", true);
        record(TASTER2, "PUBLIC", false);

        var first = reports.report(
                FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, " 12,000원이에요 ", TASTER));
        var again = reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, null, TASTER));
        var menu = reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.MENU_CHANGED, null, TASTER));

        assertThat(first.response().duplicate()).isFalse();
        assertThat(first.menuReport().authorId()).isEqualTo(TASTER);
        assertThat(first.menuReport().record().placeName()).isEqualTo("국밥집");
        assertThat(first.menuReport().kind()).isEqualTo(MenuReportKind.WRONG_PRICE);
        assertThat(again.response().duplicate()).isTrue();
        assertThat(again.menuReport()).isNull();
        assertThat(menu.menuReport().kind()).isEqualTo(MenuReportKind.MENU_CHANGED);
        assertThat(jdbc.queryForList("SELECT DISTINCT status FROM place_reports", String.class))
                .containsExactly("FORWARDED");
        assertThat(jdbc.queryForObject("SELECT memo FROM place_reports WHERE reason = 'WRONG_PRICE'", String.class))
                .isEqualTo("12,000원이에요");

        // 맛객이 기록을 고치면 알림 키가 바뀌어, 새 제보는 다시 알립니다(같은 사람의 경우는 아래 테스트).
        jdbc.update(
                "UPDATE restaurant_records SET edited_at = now() + interval '1 minute' WHERE record_id = ?", recordId);
        var afterEdit =
                reports.report(TASTER2, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, null, TASTER));
        assertThat(afterEdit.menuReport().editedKey())
                .isNotEqualTo(first.menuReport().editedKey());
        assertThat(first.menuReport().record().recordId()).isEqualTo(recordId);

        // 내 기록, 맛객이 없는 요청, 대표 메뉴가 없는 기록, 나만 보기 기록은 받지 않습니다.
        UUID privateTaster = UUID.randomUUID();
        record(privateTaster, "PRIVATE", true);
        assertStatus(HttpStatus.BAD_REQUEST, TASTER, PlaceReportReason.WRONG_PRICE, TASTER);
        assertStatus(HttpStatus.BAD_REQUEST, FIRST, PlaceReportReason.WRONG_PRICE, null);
        assertStatus(HttpStatus.NOT_FOUND, FIRST, PlaceReportReason.WRONG_PRICE, TASTER2);
        assertStatus(HttpStatus.NOT_FOUND, FIRST, PlaceReportReason.MENU_CHANGED, privateTaster);
    }

    @Test
    void 맛객이_기록을_고친_뒤_같은_사람이_같은_이유로_다시_제보하면_새_제보로_받아_다시_알리고_고치기_전에는_한_번이다() {
        UUID recordId = record(TASTER, "PUBLIC", true);

        var first = reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, null, TASTER));
        var beforeEdit =
                reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, null, TASTER));
        jdbc.update(
                "UPDATE restaurant_records SET edited_at = now() + interval '1 minute' WHERE record_id = ?", recordId);
        var afterEdit =
                reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, null, TASTER));
        var againAfterEdit =
                reports.report(FIRST, placeId, new PlaceReportRequest(PlaceReportReason.WRONG_PRICE, null, TASTER));

        assertThat(first.menuReport()).isNotNull();
        assertThat(beforeEdit.response().duplicate()).isTrue();
        assertThat(beforeEdit.menuReport()).isNull();
        assertThat(afterEdit.response().duplicate()).isFalse();
        assertThat(afterEdit.menuReport()).isNotNull();
        assertThat(afterEdit.menuReport().editedKey())
                .isNotEqualTo(first.menuReport().editedKey());
        assertThat(againAfterEdit.response().duplicate()).isTrue();
        assertThat(againAfterEdit.menuReport()).isNull();
        // 제보 행은 고치기 전·후로 하나씩, 그때의 기록 수정 시각과 함께 남습니다.
        assertThat(jdbc.queryForObject(
                        "SELECT count(DISTINCT record_edited_at) FROM place_reports WHERE record_id = ?",
                        Integer.class,
                        recordId))
                .isEqualTo(2);
    }

    private PlaceReportResponse report(UUID accountId, String place, PlaceReportRequest request) {
        return reports.report(accountId, place, request).response();
    }

    private void assertStatus(HttpStatus status, UUID accountId, PlaceReportReason reason, UUID tasterId) {
        assertThatThrownBy(() -> reports.report(accountId, placeId, new PlaceReportRequest(reason, null, tasterId)))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode())
                        .isEqualTo(status));
    }

    private UUID record(UUID authorId, String visibility, boolean withMenu) {
        UUID recordId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?::uuid, ?, '맛객', '맛있어요', ?)
                """,
                recordId,
                placeId,
                authorId,
                visibility);
        if (withMenu) {
            jdbc.update(
                    """
                    INSERT INTO restaurant_record_menus (menu_id, record_id, menu_name, price_amt, sort_no, photo_data, photo_mime_type)
                    VALUES (?, ?, '국밥', 9000, 0, ?, 'image/jpeg')
                    """,
                    UUID.randomUUID(),
                    recordId,
                    new byte[] {1});
        }
        return recordId;
    }
}
