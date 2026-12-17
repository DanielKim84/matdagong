package kr.matdagong.place.admin;

import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 다공 관리자 화면 왼쪽 메뉴에 보일 장소 쪽 "처리할 것" 수를 셉니다(matdagong-api AdminSummaryController).
 * 메뉴 숫자는 화면의 "처리할 것" 목록과 같은 기준이어야 하므로, 목록 쿼리를 바꾸면 여기도 함께 맞춥니다.
 */
@Service
@Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
public class PlaceAdminQueue {
    private final JdbcTemplate jdbc;

    public PlaceAdminQueue(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 확인 전 가게 제보가 있는 가게 수입니다. 화면은 같은 가게의 제보를 한 줄로 묶습니다. */
    public int placeReports() {
        return jdbc.queryForObject(
                "SELECT count(DISTINCT place_id) FROM place_reports WHERE status = 'RECEIVED'", Integer.class);
    }
}
