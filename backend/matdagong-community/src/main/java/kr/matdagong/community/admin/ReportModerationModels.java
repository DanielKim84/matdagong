package kr.matdagong.community.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.community.report.ReportModels.ReportReason;
import kr.matdagong.community.report.TasterAppealService.AppealStatus;

/** 다공 관리자 "맛객 신고"·"이의 신청" 화면의 자료형입니다(TasterReportModeration, TasterAppealModeration). */
public final class ReportModerationModels {
    private ReportModerationModels() {}

    /** 맛객 신고 처리: KEEP(신고 맞음, 신고를 남겨 계속 셈), CLEAR(문제 없음, 신고를 지움). DB에는 ACTIONED·DISMISSED로 남습니다. */
    public enum ReportDecision {
        KEEP,
        CLEAR;

        String reportStatus() {
            return this == KEEP ? "ACTIONED" : "DISMISSED";
        }

        static ReportDecision fromStatus(String status) {
            return "ACTIONED".equals(status) ? KEEP : CLEAR;
        }
    }

    public record ReasonCount(ReportReason reason, int count) {}

    /** 확인할 맛객 한 줄입니다. reporters는 남은 신고를 낸 사람 수(자동 가림 기준)입니다. */
    public record ReportedTaster(
            UUID accountId,
            String nickname,
            String avatarUrl,
            int reporters,
            List<ReasonCount> reasons,
            boolean hidden,
            boolean appealPending,
            Instant requestedAt) {}

    /** 맛객 신고 "처리 끝" 한 줄입니다. 한 번의 처리로 바꾼 신고를 묶습니다. */
    public record ReportDecisionRow(
            UUID accountId,
            String nickname,
            String avatarUrl,
            ReportDecision result,
            int reporters,
            List<ReasonCount> reasons,
            UUID adminId,
            Instant handledAt) {}

    /**
     * 받은 신고 한 건입니다. reporterNo는 이 화면 안에서만 쓰는 신고한 사람 번호(1부터)로, 누가 신고했는지는 보여 주지 않으면서
     * 같은 사람의 신고를 한 명으로 세어 "지우면 남는 신고 수"를 화면에서 미리 셀 수 있게 합니다. status는 PENDING·ACTIONED·DISMISSED입니다.
     */
    public record ReportItem(
            UUID reportId,
            ReportReason reason,
            String memo,
            UUID placeId,
            String placeName,
            Instant reportedAt,
            String status,
            int reporterNo) {
        public ReportItem withPlaceName(String name) {
            return new ReportItem(reportId, reason, memo, placeId, name, reportedAt, status, reporterNo);
        }
    }

    /** 맛객 신고 오른쪽 칸입니다. publicRecords·photos는 장소 DB 값이라 matdagong-api가 채웁니다. */
    public record ReportedTasterDetail(
            UUID accountId,
            String nickname,
            String intro,
            String avatarUrl,
            Instant joinedAt,
            int subscribers,
            int reporters,
            Instant hiddenAt,
            boolean appealPending,
            List<ReportItem> reports) {
        public ReportedTasterDetail withReports(List<ReportItem> items) {
            return new ReportedTasterDetail(
                    accountId,
                    nickname,
                    intro,
                    avatarUrl,
                    joinedAt,
                    subscribers,
                    reporters,
                    hiddenAt,
                    appealPending,
                    items);
        }
    }

    /**
     * 이의 신청 목록 한 줄입니다. 처리 전이면 removedReports·adminId·handledAt이 비어 있습니다. afterKeep은 신청 전에 맛객 신고
     * 화면에서 "신고 맞음"으로 처리된 적이 있는지입니다(목록의 "계속 가림 뒤"·"자동 가림" 표시).
     */
    public record AppealRow(
            UUID appealId,
            UUID accountId,
            String nickname,
            String avatarUrl,
            boolean hidden,
            boolean afterKeep,
            int reporters,
            Instant requestedAt,
            AppealStatus status,
            Integer removedReports,
            UUID adminId,
            Instant handledAt) {}

    /** 이 맛객의 신고를 맛객 신고 화면에서 마지막으로 처리한 일입니다(이의 신청 화면 위쪽 한 줄). */
    public record LastDecision(ReportDecision result, UUID adminId, Instant handledAt) {}

    /**
     * 이의 신청 오른쪽 칸입니다. 처리 전이면 reports는 남은 신고, 처리했으면 그 신청으로 바꾼 신고입니다. ordinal은 이번에 가려진
     * 뒤 몇 번째 신청인지입니다.
     */
    public record AppealDetail(
            UUID appealId,
            UUID accountId,
            String nickname,
            String avatarUrl,
            String message,
            Instant requestedAt,
            AppealStatus status,
            String reply,
            Integer removedReports,
            UUID adminId,
            Instant handledAt,
            int ordinal,
            Instant hiddenAt,
            LastDecision lastDecision,
            List<ReportItem> reports) {
        public AppealDetail with(LastDecision decision, List<ReportItem> items) {
            return new AppealDetail(
                    appealId,
                    accountId,
                    nickname,
                    avatarUrl,
                    message,
                    requestedAt,
                    status,
                    reply,
                    removedReports,
                    adminId,
                    handledAt,
                    ordinal,
                    hiddenAt,
                    decision,
                    items);
        }
    }

    /** SQL의 array_agg(reason) 칼럼을 이유별 건수(많은 것부터)로 바꿉니다. */
    static List<ReasonCount> reasonCounts(ResultSet rs, String column) throws SQLException {
        Map<ReportReason, Integer> counts = new LinkedHashMap<>();
        for (String reason : JdbcArrays.strings(rs, column)) {
            counts.merge(ReportReason.valueOf(reason), 1, Integer::sum);
        }
        return counts.entrySet().stream()
                .map(entry -> new ReasonCount(entry.getKey(), entry.getValue()))
                .sorted(Comparator.comparingInt(ReasonCount::count).reversed().thenComparing(count -> count.reason()
                        .ordinal()))
                .toList();
    }
}
