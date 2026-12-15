package kr.matdagong.place.profile;

import java.util.UUID;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 조회하는 사람이 프로필 편집에서 고른 "피하고 싶은 조건"(예: 노키즈존)이 공개 기록에 있는 장소입니다. 발견 지도·피드·스토리·맛객
 * 프로필 목록은 이 장소를 서버에서 빼고 보냅니다(2026-12-15, 화면에서 거르면 피드 한 묶음 10개가 8개로 줄어 보이던 것을 고침).
 * 조건은 커뮤니티 모듈에서 바로 읽어(TasterDirectory) 저장하는 즉시 반영됩니다. 장소 SQL의 {@code = ANY(?::uuid[])}에 넣을
 * 문자열 배열로 돌려줍니다(HiddenTasters와 같은 모양).
 *
 * <p>신고로 가려진 맛객의 기록은 보이지 않으므로 그 조건으로는 빼지 않고, 내가 직접 기록한 곳과 하트·다녀온 곳은 조건과 상관없이
 * 남깁니다(내 다이어리·내 지도에 있는데 사라지지 않게). 내 지도(PlaceBrowseService.marked)·상세·최근 본 곳은 거르지 않습니다.
 */
@Component
public class AvoidedPlaces {
    private final JdbcTemplate jdbc;
    private final TasterDirectory tasters;

    public AvoidedPlaces(@PlaceDatabase JdbcTemplate jdbc, TasterDirectory tasters) {
        this.jdbc = jdbc;
        this.tasters = tasters;
    }

    /** 고른 조건이 없으면 DB를 읽지 않고 빈 배열입니다. hiddenIds는 HiddenTasters.idsExcept(viewerId) 값입니다. */
    public String[] idsFor(UUID viewerId, String[] hiddenIds) {
        String[] conditions = tasters.excludedConditions(viewerId).toArray(String[]::new);
        if (conditions.length == 0) return new String[0];
        return jdbc.queryForList(
                        """
                        SELECT DISTINCT r.place_id::text FROM restaurant_records r
                        JOIN restaurant_record_visit_conditions c ON c.record_id = r.record_id
                        WHERE r.visibility = 'PUBLIC' AND NOT (r.account_id = ANY(?::uuid[]))
                          AND c.condition_name = ANY(?::text[])
                          AND NOT EXISTS (SELECT 1 FROM restaurant_records mine
                                          WHERE mine.place_id = r.place_id AND mine.account_id = ?)
                          AND NOT EXISTS (SELECT 1 FROM user_place_likes l
                                          WHERE l.place_id = r.place_id AND l.account_id = ?)
                          AND NOT EXISTS (SELECT 1 FROM user_place_visits v
                                          WHERE v.place_id = r.place_id AND v.account_id = ?)
                        """,
                        String.class,
                        hiddenIds,
                        conditions,
                        viewerId,
                        viewerId,
                        viewerId)
                .toArray(String[]::new);
    }
}
