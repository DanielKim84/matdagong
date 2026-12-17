package kr.matdagong.place.admin;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 다공 관리자 화면이 커뮤니티 DB 자료(신고·이의 신청·태그)에 덧붙이는 장소 DB 값입니다. 신고한 가게 이름, 맛객의 공개 기록 수,
 * 태그별 기록 수를 읽고, 태그 이름·분류를 바꾸면 기록 태그도 맞춥니다(matdagong-api AdminTasterReportController·AdminTagController).
 */
@Service
@Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
public class PlaceAdminLookups {
    private final JdbcTemplate jdbc;

    public PlaceAdminLookups(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 장소 ID별 가게 이름입니다. 지워진 가게는 빠집니다. */
    public Map<UUID, String> placeNames(Collection<UUID> placeIds) {
        Map<UUID, String> names = new HashMap<>();
        if (placeIds.isEmpty()) return names;
        jdbc.query(
                "SELECT place_id, place_name FROM restaurant_places WHERE place_id = ANY(?::uuid[])",
                rs -> {
                    names.put(rs.getObject("place_id", UUID.class), rs.getString("place_name"));
                },
                (Object) JdbcArrays.uuidParam(placeIds));
        return names;
    }

    /**
     * 태그 이름별 기록 수입니다(태그 관리 "기록" 칸). 취향 태그는 기록 태그(restaurant_record_tags), 매장 이용 태그는 매장 이용
     * 조건(restaurant_record_visit_conditions)에서 셉니다. 공개·비공개 기록을 모두 셉니다(지우면 둘 다에서 사라지므로).
     */
    public Map<String, Integer> tagRecordCounts() {
        Map<String, Integer> counts = new HashMap<>();
        jdbc.query(
                """
                SELECT tag_name AS name, count(*) AS records FROM restaurant_record_tags GROUP BY tag_name
                UNION ALL
                SELECT condition_name, count(*) FROM restaurant_record_visit_conditions GROUP BY condition_name
                """,
                rs -> {
                    counts.merge(rs.getString("name"), rs.getInt("records"), Integer::sum);
                });
        return counts;
    }

    /** 태그 하나의 기록 수입니다(지우기 전 확인). */
    public int tagRecordCount(String name) {
        return jdbc.queryForObject(
                """
                SELECT (SELECT count(*) FROM restaurant_record_tags WHERE tag_name = ?)
                       + (SELECT count(*) FROM restaurant_record_visit_conditions WHERE condition_name = ?)
                """,
                Integer.class,
                name,
                name);
    }

    /**
     * 태그 관리에서 태그 이름·분류를 바꾸면 기록에 남은 같은 태그도 같은 값으로 맞춥니다(커뮤니티 TasteTagDictionary). 매장 이용 태그는
     * 기록의 매장 이용 조건 표에 이름만 남아 있습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void changeRecordTags(String oldName, String newName, TasteTagGroup group) {
        if (group == TasteTagGroup.VISIT) {
            jdbc.update(
                    "UPDATE restaurant_record_visit_conditions SET condition_name = ? WHERE condition_name = ?",
                    newName,
                    oldName);
            return;
        }
        jdbc.update(
                "UPDATE restaurant_record_tags SET tag_name = ?, tag_group = ? WHERE tag_name = ?",
                newName,
                group.name(),
                oldName);
    }

    /** 맛객의 공개 기록 수입니다(맛객 신고 오른쪽 칸 "공개 기록"). */
    public int publicRecordCount(UUID accountId) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM restaurant_records WHERE account_id = ? AND visibility = 'PUBLIC'",
                Integer.class,
                accountId);
    }
}
