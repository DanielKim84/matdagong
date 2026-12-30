package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.ReportModerationModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.report.ReportModels.ReportReason;
import kr.matdagong.community.report.ReportModels.ReportRequest;
import kr.matdagong.community.report.ReportThresholds;
import kr.matdagong.community.report.TasterAppealService;
import kr.matdagong.community.report.TasterAppealService.AppealStatus;
import kr.matdagong.community.report.TasterReportService;
import kr.matdagong.community.setting.OperationSettingsStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 관리자 맛객 신고 처리(신고 맞음·문제 없음)와 이의 신청(고른 신고 지우기·받아들이지 않음, 15일 뒤 다시 신청)이 같은 셈법으로
 * 가림을 걸고 푸는지 실제 스키마로 확인합니다.
 */
class TasterReportModerationIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID TARGET = UUID.fromString("30000000-0000-0000-0000-000000000001");
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");
    private static final List<UUID> REPORTERS = IntStream.rangeClosed(1, 6)
            .mapToObj(index -> UUID.fromString("40000000-0000-0000-0000-00000000000" + index))
            .toList();

    private NotificationService notifications;
    private TasterReportService reports;
    private TasterReportModeration moderation;
    private TasterAppealService appeals;
    private TasterAppealModeration appealModeration;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_notifications, admin_action_logs");
        notifications = new NotificationService(jdbc, new OperationSettingsStore(jdbc));
        ReportThresholds thresholds = new ReportThresholds(jdbc, notifications, new OperationSettingsStore(jdbc));
        reports = new TasterReportService(jdbc, thresholds);
        moderation = new TasterReportModeration(jdbc, thresholds);
        appeals = new TasterAppealService(jdbc, new OperationSettingsStore(jdbc));
        appealModeration = new TasterAppealModeration(jdbc, thresholds, notifications);
        profile(TARGET, "홍보왕");
        for (int index = 0; index < REPORTERS.size(); index++) profile(REPORTERS.get(index), "신고자" + index);
    }

    @Test
    void 문제_없음은_신고를_지워_가림을_풀고_처리_끝으로_옮긴다() {
        reportBy(5);
        assertThat(appeals.status(TARGET).hiddenAt()).isNotNull();
        assertThat(moderation.openTasters(ListCursor.OLDEST, 20))
                .singleElement()
                .satisfies(row -> {
                    assertThat(row.reporters()).isEqualTo(5);
                    assertThat(row.hidden()).isTrue();
                    assertThat(row.reasons()).containsExactly(new ReasonCount(ReportReason.SPAM, 5));
                });

        moderation.decide(TARGET, ReportDecision.CLEAR, ADMIN);

        assertThat(appeals.status(TARGET).hiddenAt()).isNull();
        assertThat(moderation.countOpen()).isZero();
        assertThat(moderation.detail(TARGET).reports()).isEmpty();
        assertThat(notifications.list(TARGET, null, KoreaTime.ZONE).items())
                .extracting(item -> item.title())
                .contains("내 프로필이 다시 보여요.");
        assertThat(moderation.decisions(ListCursor.NEWEST, "홍보", 20))
                .singleElement()
                .satisfies(row -> {
                    assertThat(row.result()).isEqualTo(ReportDecision.CLEAR);
                    assertThat(row.reporters()).isEqualTo(5);
                    assertThat(row.adminId()).isEqualTo(ADMIN);
                });
        assertThat(moderation.countDecisions("없는이름")).isZero();
        assertStatus(() -> moderation.decide(TARGET, ReportDecision.CLEAR, ADMIN), HttpStatus.CONFLICT);
    }

    @Test
    void 신고_맞음은_신고를_남겨_계속_가리고_새_신고가_와야_다시_목록에_오른다() {
        reportBy(5);

        moderation.decide(TARGET, ReportDecision.KEEP, ADMIN);

        assertThat(appeals.status(TARGET).hiddenAt()).isNotNull();
        assertThat(moderation.countOpen()).isZero();
        assertThat(moderation.detail(TARGET).reporters()).isEqualTo(5);

        reportBy(1);
        assertThat(moderation.countOpen()).isEqualTo(1);
        assertThat(moderation.detail(TARGET).reporters()).isEqualTo(6);
    }

    @Test
    void 고른_신고를_지우면_남은_신고로_다시_세어_가림이_풀린다() {
        reportBy(5);
        appeals.appeal(TARGET, "가게 사장이 아니라 그냥 단골이에요.");
        assertStatus(() -> appeals.appeal(TARGET, "한 번 더"), HttpStatus.CONFLICT);
        AppealRow open = appealModeration.openAppeals(ListCursor.OLDEST, 20).getFirst();
        AppealDetail detail = appealModeration.detail(open.appealId());
        assertThat(detail.ordinal()).isEqualTo(1);
        assertThat(detail.reports()).hasSize(5);

        List<UUID> removing =
                detail.reports().stream().limit(2).map(ReportItem::reportId).toList();
        appealModeration.decide(open.appealId(), removing, "광고로 보기 어려운 신고 2건을 지웠어요.", ADMIN);

        assertThat(appeals.status(TARGET).hiddenAt()).isNull();
        assertThat(appealModeration.countOpen()).isZero();
        AppealDetail handled = appealModeration.detail(open.appealId());
        // 처리 결과(받아들임 · 지운 신고 수)는 관리자 화면에 보내지 않고 기록으로만 남깁니다.
        assertThat(jdbc.queryForMap(
                        "SELECT appeal_st, removed_reports FROM taster_appeals WHERE appeal_id = ?", open.appealId()))
                .containsEntry("appeal_st", AppealStatus.ACCEPTED.name())
                .containsEntry("removed_reports", 2);
        assertThat(handled.reports())
                .extracting(ReportItem::status)
                .containsOnly("DISMISSED", "ACTIONED")
                .hasSize(5);
        assertThat(moderation.detail(TARGET).reporters()).isEqualTo(3);
        // 가림을 푼 알림 대신 답변 알림 하나만 갑니다.
        assertThat(notifications.list(TARGET, null, KoreaTime.ZONE).items())
                .extracting(item -> item.title())
                .contains("이의 신청을 받아들였어요.")
                .doesNotContain("내 프로필이 다시 보여요.");
    }

    @Test
    void 받아들이지_않으면_계속_가리고_15일_뒤에_다시_신청할_수_있다() {
        reportBy(5);
        appeals.appeal(TARGET, "억울해요.");
        UUID appealId =
                appealModeration.openAppeals(ListCursor.OLDEST, 20).getFirst().appealId();

        appealModeration.decide(appealId, List.of(), "사진에 다른 가게 쿠폰이 있어 그대로 둘게요.", ADMIN);

        TasterAppealService.ModerationStatus status = appeals.status(TARGET);
        assertThat(status.hiddenAt()).isNotNull();
        assertThat(status.appeal().status()).isEqualTo(AppealStatus.REJECTED);
        assertThat(status.appeal().reply()).startsWith("사진에");
        assertThat(status.canAppeal()).isFalse();
        assertThat(Duration.between(status.appeal().handledAt(), status.nextAppealAt()))
                .isEqualTo(Duration.ofDays(15));
        assertStatus(() -> appeals.appeal(TARGET, "다시요"), HttpStatus.CONFLICT);
        assertStatus(() -> appealModeration.decide(appealId, List.of(), "또", ADMIN), HttpStatus.CONFLICT);

        jdbc.update("UPDATE taster_appeals SET handled_at = handled_at - interval '16 days'");
        assertThat(appeals.status(TARGET).canAppeal()).isTrue();
        appeals.appeal(TARGET, "사진을 지웠어요.");
        UUID second =
                appealModeration.openAppeals(ListCursor.OLDEST, 20).getFirst().appealId();
        AppealDetail detail = appealModeration.detail(second);
        assertThat(detail.ordinal()).isEqualTo(2);
        assertThat(detail.reports()).extracting(ReportItem::status).containsOnly("ACTIONED");
    }

    @Test
    void 이_맛객의_남은_신고가_아니면_지울_수_없고_답변은_꼭_써야_한다() {
        reportBy(5);
        appeals.appeal(TARGET, "억울해요.");
        UUID appealId =
                appealModeration.openAppeals(ListCursor.OLDEST, 20).getFirst().appealId();

        assertStatus(
                () -> appealModeration.decide(appealId, List.of(UUID.randomUUID()), "지웠어요.", ADMIN),
                HttpStatus.BAD_REQUEST);
        assertStatus(() -> appealModeration.decide(appealId, List.of(), "  ", ADMIN), HttpStatus.BAD_REQUEST);
        assertStatus(() -> appeals.appeal(REPORTERS.get(0), "가려지지 않았는데요"), HttpStatus.CONFLICT);
    }

    @Test
    void 처리한_이의_신청은_최근_처리한_것부터_이어_주고_닉네임으로_찾으며_확인_전_신청은_넣지_않는다() {
        // 홍보왕은 신고 2건을 지워 받아들이고, 신고자5는 받아들이지 않습니다.
        reportBy(5);
        appeals.appeal(TARGET, "가게 사장이 아니라 그냥 단골이에요.");
        AppealRow firstOpen =
                appealModeration.openAppeals(ListCursor.OLDEST, 20).getFirst();
        List<UUID> removing = appealModeration.detail(firstOpen.appealId()).reports().stream()
                .limit(2)
                .map(ReportItem::reportId)
                .toList();
        appealModeration.decide(firstOpen.appealId(), removing, "신고 2건을 지웠어요.", ADMIN);
        UUID second = REPORTERS.get(5);
        REPORTERS.stream()
                .limit(5)
                .forEach(reporter ->
                        reports.report(reporter, second, new ReportRequest(ReportReason.SPAM, "가게 홍보만 해요.", null)));
        appeals.appeal(second, "억울해요.");
        UUID secondAppeal =
                appealModeration.openAppeals(ListCursor.OLDEST, 20).getFirst().appealId();

        // 확인 전 신청은 처리 끝 목록·수에 없습니다.
        assertThat(appealModeration.countHandled(null)).isEqualTo(1);
        assertThat(appealModeration.handledAppeals(ListCursor.NEWEST, null, 20))
                .extracting(AppealRow::appealId)
                .containsExactly(firstOpen.appealId());

        appealModeration.decide(secondAppeal, List.of(), "그대로 둘게요.", ADMIN);
        // 처리 순서가 분명하도록 먼저 처리한 신청을 한 시간 앞으로 둡니다.
        jdbc.update(
                "UPDATE taster_appeals SET handled_at = handled_at - INTERVAL '1 hour' WHERE appeal_id = ?",
                firstOpen.appealId());

        List<AppealRow> handled = appealModeration.handledAppeals(ListCursor.NEWEST, null, 20);
        assertThat(handled).extracting(AppealRow::nickname).containsExactly("신고자5", "홍보왕");
        assertThat(handled.getFirst()).satisfies(row -> {
            assertThat(row.status()).isEqualTo(AppealStatus.REJECTED);
            assertThat(row.removedReports()).isZero();
            assertThat(row.hidden()).isTrue();
            assertThat(row.reporters()).isEqualTo(5);
            assertThat(row.adminId()).isEqualTo(ADMIN);
            assertThat(row.handledAt()).isNotNull();
        });
        assertThat(handled.getLast()).satisfies(row -> {
            assertThat(row.status()).isEqualTo(AppealStatus.ACCEPTED);
            assertThat(row.removedReports()).isEqualTo(2);
            assertThat(row.hidden()).isFalse();
            assertThat(row.reporters()).isEqualTo(3);
        });
        // 한 줄씩 받아도 앞 줄의 위치 뒤로 이어집니다.
        List<AppealRow> firstPage = appealModeration.handledAppeals(ListCursor.NEWEST, null, 1);
        assertThat(firstPage).extracting(AppealRow::nickname).containsExactly("신고자5");
        ListCursor next = new ListCursor(
                firstPage.getFirst().handledAt(), firstPage.getFirst().appealId());
        assertThat(appealModeration.handledAppeals(next, null, 1))
                .extracting(AppealRow::nickname)
                .containsExactly("홍보왕");
        ListCursor end =
                new ListCursor(handled.getLast().handledAt(), handled.getLast().appealId());
        assertThat(appealModeration.handledAppeals(end, null, 1)).isEmpty();

        // 닉네임 일부로 찾고, 찾는 글의 %는 글자 그대로 봅니다.
        assertThat(appealModeration.handledAppeals(ListCursor.NEWEST, "홍보", 20))
                .extracting(AppealRow::nickname)
                .containsExactly("홍보왕");
        assertThat(appealModeration.countHandled(null)).isEqualTo(2);
        assertThat(appealModeration.countHandled("홍보")).isEqualTo(1);
        assertThat(appealModeration.countHandled("신고자")).isEqualTo(1);
        assertThat(appealModeration.countHandled("%")).isZero();
        assertThat(appealModeration.handledAppeals(ListCursor.NEWEST, "없는이름", 20))
                .isEmpty();
    }

    /** 아직 신고하지 않은 사람 count명이 차례로 광고로 신고합니다. */
    private void reportBy(int count) {
        List<String> already = jdbc.queryForList(
                "SELECT reporter_account_id::text FROM taster_reports WHERE target_account_id = ?",
                String.class,
                TARGET);
        REPORTERS.stream()
                .filter(reporter -> !already.contains(reporter.toString()))
                .limit(count)
                .forEach(reporter ->
                        reports.report(reporter, TARGET, new ReportRequest(ReportReason.SPAM, "가게 홍보만 해요.", null)));
    }

    private static void assertStatus(Runnable action, HttpStatus status) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                        exception.getStatusCode())
                .isEqualTo(status));
    }

    private static void profile(UUID accountId, String nickname) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
    }
}
