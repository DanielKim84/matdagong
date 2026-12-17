package kr.matdagong.community.admin;

import kr.matdagong.community.CommunityDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 다공 관리자 화면 왼쪽 메뉴에 보일 커뮤니티 쪽 "처리할 것" 수를 셉니다(matdagong-api AdminSummaryController).
 * 메뉴 숫자는 화면의 "처리할 것" 목록과 같은 기준이어야 하므로, 목록 쿼리를 바꾸면 여기도 함께 맞춥니다.
 */
@Service
@Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
public class CommunityAdminQueue {
    private final JdbcTemplate jdbc;

    public CommunityAdminQueue(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 확인할 맛객 수입니다. 확인 전 신고를 모두 처리하면 확인 목록에서 빠지므로(ReportThresholds) 목록에 오른 맛객만 셉니다
     * (TasterReportModeration.countOpen과 같은 조건).
     */
    public int tasterReports() {
        return jdbc.queryForObject(
                "SELECT count(*) FROM taster_moderations WHERE review_requested_at IS NOT NULL", Integer.class);
    }

    /** 확인 전 이의 신청 수입니다(TasterAppealModeration.countOpen과 같은 조건). */
    public int appeals() {
        return jdbc.queryForObject("SELECT count(*) FROM taster_appeals WHERE appeal_st = 'PENDING'", Integer.class);
    }

    /** 검토 전 태그 요청 수입니다. 같은 종류·같은 이름(대소문자 무시) 요청은 화면에서 한 줄로 묶으므로 한 건으로 셉니다. */
    public int tagRequests() {
        return jdbc.queryForObject(
                """
                SELECT count(*) FROM (
                    SELECT 1 FROM taste_tag_requests WHERE request_st = 'PENDING' GROUP BY request_type, lower(tag_name)
                ) grouped
                """,
                Integer.class);
    }
}
