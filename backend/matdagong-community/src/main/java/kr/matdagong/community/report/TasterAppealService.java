package kr.matdagong.community.report;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.ReportModels.ReportReason;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 신고로 가려진 맛객이 나 탭에서 보는 안내(받은 신고 요약·이의 신청 상태)와 이의 신청 받기입니다. 신고한 사람과 신고 글은 보여 주지
 * 않고 이유별 건수만 알립니다(보복을 막으려고, 2026-12-16 결정). 이의 신청은 가려진 동안 한 번에 하나만 받고, 처리된 뒤에는 운영 설정의
 * 기간(APPEAL_RETRY_DAYS, 처음 15일)이 지나야 다시 받습니다(같은 신청이 끝없이 들어오지 않게 하되 영구 차단처럼 되지 않게, 2026-12-16 사용자 결정).
 */
@Service
public class TasterAppealService {
    private static final DateTimeFormatter DOT_DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd");

    private final JdbcTemplate jdbc;
    private final OperationSettings settings;

    public TasterAppealService(@CommunityDatabase JdbcTemplate jdbc, OperationSettings settings) {
        this.jdbc = jdbc;
        this.settings = settings;
    }

    /** 가려지지 않았으면 hidden=false만 채웁니다(나 탭 안내를 그리지 않음). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public ModerationStatus status(UUID accountId) {
        Instant hiddenAt = jdbc
                .query(
                        "SELECT hidden_at FROM taster_moderations WHERE account_id = ? AND hidden_at IS NOT NULL",
                        (rs, row) -> JdbcTimes.instant(rs, "hidden_at"),
                        accountId)
                .stream()
                .findFirst()
                .orElse(null);
        if (hiddenAt == null) return new ModerationStatus(false, null, List.of(), null, false, null);

        List<ReasonCount> reports = jdbc.query(
                """
                SELECT reason, count(*) AS reports FROM taster_reports
                WHERE target_account_id = ? AND %s
                GROUP BY reason ORDER BY count(*) DESC, reason
                """
                        .formatted(ReportThresholds.remainingReports("taster_reports")),
                (rs, row) -> new ReasonCount(ReportReason.valueOf(rs.getString("reason")), rs.getInt("reports")),
                accountId);
        // 이번에 가려진 뒤 낸 신청만 봅니다(전에 가려졌다 풀린 때의 신청은 이번 신청을 막지 않음).
        Appeal latest = latestAppeal(accountId, hiddenAt);
        Instant nextAppealAt = latest == null || latest.handledAt() == null
                ? null
                // 다시 신청할 수 있을 때까지의 기간은 운영 설정에서 읽습니다. 화면은 서버가 준 nextAppealAt만 씁니다.
                : latest.handledAt().plus(Duration.ofDays(settings.number(OperationSetting.APPEAL_RETRY_DAYS)));
        boolean canAppeal = latest == null || (latest.handledAt() != null && !nextAppealAt.isAfter(Instant.now()));
        return new ModerationStatus(true, hiddenAt, reports, latest, canAppeal, canAppeal ? null : nextAppealAt);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void appeal(UUID accountId, String message) {
        String text = message == null ? "" : message.strip();
        if (text.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "왜 억울한지 적어 주세요.");
        // 같은 계정이 두 번 눌러도 한 건만 들어가도록 프로필을 잠그고 상태를 봅니다.
        if (!ProfileQueries.lock(jdbc, accountId)) throw ApiErrors.profileRequired();
        ModerationStatus status = status(accountId);
        if (!status.hidden()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "가려진 동안에만 이의 신청을 할 수 있어요.");
        }
        if (status.appeal() != null && status.appeal().status() == AppealStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 이의 신청을 받았어요. 운영팀이 확인하고 있어요.");
        }
        if (!status.canAppeal()) {
            // 날짜는 앱의 날짜 하나 알림 형식(formatDotDate, "2026.12.31")과 같게 씁니다.
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    DOT_DATE.format(status.nextAppealAt().atZone(KoreaTime.ZONE)) + "부터 다시 신청할 수 있어요.");
        }
        jdbc.update("INSERT INTO taster_appeals (account_id, message) VALUES (?, ?)", accountId, text);
    }

    private Appeal latestAppeal(UUID accountId, Instant hiddenAt) {
        return jdbc
                .query(
                        """
                        SELECT appeal_st, reg_dt, reply, handled_at FROM taster_appeals
                        WHERE account_id = ? AND reg_dt >= ? ORDER BY reg_dt DESC LIMIT 1
                        """,
                        (rs, row) -> new Appeal(
                                AppealStatus.valueOf(rs.getString("appeal_st")),
                                JdbcTimes.instant(rs, "reg_dt"),
                                rs.getString("reply"),
                                JdbcTimes.instant(rs, "handled_at")),
                        accountId,
                        hiddenAt.atOffset(ZoneOffset.UTC))
                .stream()
                .findFirst()
                .orElse(null);
    }

    /** 이의 신청 상태입니다. DB taster_appeals.appeal_st와 같은 값입니다. */
    public enum AppealStatus {
        PENDING,
        REJECTED,
        ACCEPTED
    }

    public record ReasonCount(ReportReason reason, int count) {}

    /** 가장 최근 이의 신청입니다. 처리 전이면 reply·handledAt이 비어 있습니다. */
    public record Appeal(AppealStatus status, Instant requestedAt, String reply, Instant handledAt) {}

    /**
     * 나 탭 안내 자료입니다.
     *
     * @param reports 남은 신고(확인 전 + 신고 맞음)의 이유별 건수입니다. 지운 신고는 빠집니다.
     * @param nextAppealAt 지금 신청할 수 없을 때, 처리된 신청 뒤 다시 신청할 수 있는 때입니다(확인 중이면 비어 있음).
     */
    public record ModerationStatus(
            boolean hidden,
            Instant hiddenAt,
            List<ReasonCount> reports,
            Appeal appeal,
            boolean canAppeal,
            Instant nextAppealAt) {}
}
