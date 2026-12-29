package kr.matdagong.community.report;

import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.notification.NotificationService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 신고 수로 관리자 확인 목록과 자동 가림을 맞춥니다. 신고를 받을 때(TasterReportService)와 관리자가 신고를 처리할 때(맛객 신고·이의
 * 신청 화면) 모두 이 셈법 하나로 다시 셉니다.
 *
 * <p>"남은 신고"는 확인 전(PENDING)과 관리자가 신고 맞음으로 남긴(ACTIONED) 신고를 낸 사람 수입니다. 지운 신고(DISMISSED)는
 * 세지 않아, 해명된 신고만 지워도 5명 아래가 되면 가림이 저절로 풀립니다(2026-12-16 사용자 결정). 기준 인원은 관리자 "운영 설정"에서
 * 정합니다(REPORT_REVIEW_REPORTERS 처음 3명이면 확인 목록, REPORT_HIDE_REPORTERS 처음 5명이면 자동 가림, 불법·음란 사진은 확인 전 신고를 낸
 * 사람이 REPORT_ILLEGAL_PHOTO_REPORTERS 처음 1명이면 확인 목록). 기준을 바꾸면 다음에 신고가
 * 들어오거나 처리될 때 그 맛객부터 새 기준으로 다시 셉니다. 부르는 쪽 트랜잭션 안에서 맛객 프로필을 잠근 뒤 불러야 합니다.
 */
@Component
public class ReportThresholds {
    private final JdbcTemplate jdbc;
    private final NotificationService notifications;
    private final OperationSettings settings;

    public ReportThresholds(
            @CommunityDatabase JdbcTemplate jdbc, NotificationService notifications, OperationSettings settings) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.settings = settings;
    }

    /**
     * "남은 신고"(확인 전 PENDING + 신고 맞음 ACTIONED) SQL 조건입니다. 셈법을 이 클래스 하나로 두므로 신고 수·목록을 읽는 다른 SQL(맛객
     * 신고·이의 신청·사용자 관리 화면, 나 탭 안내)도 이 조각을 씁니다.
     *
     * @param table taster_reports의 별칭(별칭이 없으면 표 이름)입니다. 코드에 고정한 글자만 넘깁니다.
     */
    public static String remainingReports(String table) {
        return table + ".status IN ('PENDING', 'ACTIONED')";
    }

    /**
     * 확인 목록·가림을 다시 맞춥니다. 처음 가려지면 본인에게 알리고, 가림이 풀리면 notifyLift일 때만 알립니다(이의 신청을 받아들여
     * 풀렸으면 관리자 답변 알림이 따로 가므로 겹치지 않게).
     */
    public void apply(UUID targetId, boolean notifyLift) {
        Counts counts = jdbc.queryForObject(
                """
                SELECT count(DISTINCT reporter_account_id) AS reporters,
                       count(*) FILTER (WHERE status = 'PENDING') AS pending,
                       count(DISTINCT reporter_account_id) FILTER (WHERE status = 'PENDING' AND reason = 'ILLEGAL_PHOTO')
                           AS pending_illegal_photo
                FROM taster_reports
                WHERE target_account_id = ? AND %s
                """
                        .formatted(remainingReports("taster_reports")),
                (rs, row) ->
                        new Counts(rs.getInt("reporters"), rs.getInt("pending"), rs.getInt("pending_illegal_photo")),
                targetId);
        boolean needsReview = counts.pending() > 0
                && (counts.reporters() >= settings.number(OperationSetting.REPORT_REVIEW_REPORTERS)
                        || counts.pendingIllegalPhotoReporters()
                                >= settings.number(OperationSetting.REPORT_ILLEGAL_PHOTO_REPORTERS));
        boolean shouldHide = counts.reporters() >= settings.number(OperationSetting.REPORT_HIDE_REPORTERS);

        // 부르는 쪽이 프로필을 잠갔으므로 읽은 뒤 바꾸는 사이에 다른 처리가 끼지 않습니다. 이미 채운 시각은 그대로 둡니다.
        OffsetDateTime wasHiddenAt = jdbc
                .query(
                        "SELECT hidden_at FROM taster_moderations WHERE account_id = ?",
                        (rs, row) -> Optional.ofNullable(rs.getObject(1, OffsetDateTime.class)),
                        targetId)
                .stream()
                .findFirst()
                .flatMap(hiddenAt -> hiddenAt)
                .orElse(null);
        int updated = jdbc.update(
                """
                UPDATE taster_moderations
                SET review_requested_at = CASE WHEN ?::boolean THEN COALESCE(review_requested_at, now()) END,
                    hidden_at = CASE WHEN ?::boolean THEN COALESCE(hidden_at, now()) END,
                    upd_dt = now()
                WHERE account_id = ?
                """,
                needsReview,
                shouldHide,
                targetId);
        if (updated == 0 && (needsReview || shouldHide)) {
            jdbc.update(
                    """
                    INSERT INTO taster_moderations (account_id, review_requested_at, hidden_at)
                    VALUES (?, CASE WHEN ?::boolean THEN now() END, CASE WHEN ?::boolean THEN now() END)
                    """,
                    targetId,
                    needsReview,
                    shouldHide);
        }
        if (wasHiddenAt == null && shouldHide) {
            OffsetDateTime hiddenAt = jdbc.queryForObject(
                    "SELECT hidden_at FROM taster_moderations WHERE account_id = ?", OffsetDateTime.class, targetId);
            notifications.hiddenByReports(
                    targetId, "hidden-by-reports:" + hiddenAt.toInstant().toEpochMilli());
        } else if (wasHiddenAt != null && !shouldHide && notifyLift) {
            notifications.hidingLifted(
                    targetId, "hiding-lifted:" + wasHiddenAt.toInstant().toEpochMilli());
        }
    }

    private record Counts(int reporters, int pending, int pendingIllegalPhotoReporters) {}
}
