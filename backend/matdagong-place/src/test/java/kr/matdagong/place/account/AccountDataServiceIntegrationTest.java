package kr.matdagong.place.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.report.PlaceReportModels.PlaceReportReason;
import kr.matdagong.place.report.PlaceReportModels.PlaceReportRequest;
import kr.matdagong.place.report.PlaceReportService;
import kr.matdagong.place.trust.TasteTrustService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 맛다공 탈퇴 때 장소 모듈의 내 데이터만 지우는지 실제 스키마로 확인합니다. */
class AccountDataServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID FIRST = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID SECOND = UUID.fromString("22222222-2222-2222-2222-222222222222");

    @BeforeEach
    void setUp() {
        truncate(
                "restaurant_places, user_place_likes, user_place_dislikes, user_place_visits, user_recent_places, place_reports");
    }

    @Test
    void 탈퇴하면_장소_모듈의_내_데이터만_모두_지워진다() {
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, '1001', '국밥집', '한식', '서울 중구 을지로 1', 37.566, 126.991)
                """,
                placeId);
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '첫맛객', '국물이 진하고 맛있어요.', 'PUBLIC')
                """,
                UUID.randomUUID(),
                placeId,
                FIRST);
        jdbc.update(
                "INSERT INTO user_place_likes (account_id, place_id) VALUES (?, ?), (?, ?)",
                FIRST,
                placeId,
                SECOND,
                placeId);
        jdbc.update("INSERT INTO user_place_dislikes (account_id, place_id) VALUES (?, ?)", FIRST, placeId);
        jdbc.update(
                "INSERT INTO user_place_visits (account_id, place_id, visit_source) VALUES (?, ?, 'RECORD')",
                FIRST,
                placeId);
        jdbc.update("INSERT INTO user_recent_places (account_id, place_id) VALUES (?, ?)", FIRST, placeId);
        new PlaceReportService(jdbc)
                .report(FIRST, placeId.toString(), new PlaceReportRequest(PlaceReportReason.CLOSED, null, null));
        // 다른 맛객도 같은 가게를 기록해 두 사람 사이 신뢰 재료(두 방향)가 생깁니다.
        UUID secondRecord = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility)
                VALUES (?, ?, ?, '둘맛객', '국물이 진하고 맛있어요.', 'PUBLIC')
                """,
                secondRecord,
                placeId,
                SECOND);
        // 첫 맛객이 스토리에서 둘째 맛객의 기록을 봤습니다.
        jdbc.update("INSERT INTO story_seen_records (account_id, record_id) VALUES (?, ?)", FIRST, secondRecord);
        TasteTrustService trust = new TasteTrustService(jdbc);
        trust.refresh(SECOND, placeId);
        assertThat(trust.statsFor(SECOND)).hasSize(1);

        new AccountDataService(jdbc, trust).deleteAll(FIRST);
        new AccountDataService(jdbc, trust).deleteAll(FIRST);

        for (String table : List.of(
                "restaurant_records",
                "user_place_likes",
                "user_place_dislikes",
                "user_place_visits",
                "user_recent_places",
                "place_reports",
                "story_seen_records")) {
            assertThat(jdbc.queryForObject(
                            "SELECT count(*) FROM " + table + " WHERE account_id = ?", Integer.class, FIRST))
                    .as(table)
                    .isZero();
        }
        assertThat(jdbc.queryForList(
                        "SELECT place_id FROM user_place_likes WHERE account_id = ?", String.class, SECOND))
                .containsExactly(placeId.toString());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_places", Integer.class))
                .isEqualTo(1);
        // 신뢰 재료는 상대 쪽 줄까지 지워집니다.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM taster_trust_places", Integer.class))
                .isZero();
    }
}
