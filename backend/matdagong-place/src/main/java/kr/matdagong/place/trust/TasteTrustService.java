package kr.matdagong.place.trust;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.module.PlaceDirectory.TrustStats;
import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 같은 맛집을 두고 나와 다른 계정이 남긴 반응을 경험 신뢰의 재료로 모아 둡니다(장소 DB taster_trust_places).
 * 인정은 기록(공개·나만 보기)이고, 가볼 곳 하트는 아직 가 보지 않은 곳이라 세지 않습니다. 엇갈림은 한쪽의 인정과 다른 쪽의 별로였던 곳이
 * 겹친 맛집입니다. 둘 다 기록한 맛집은 "어떤 곳이었나요?" 태그와 매장 이용 조건이 겹친 정도(겹친 수 ÷ 합친 수)도 남깁니다.
 *
 * <p>기록·별로였어요가 바뀌면 그 계정·그 맛집 한 곳의 줄만 다시 계산합니다({@link #refresh}, 2026-12-18 점검 8번). 그 맛집에 반응을 남긴
 * 사람 수만큼만 일하므로 전체 이용자 수와 상관없고, 목록은 내 줄만 모아 읽습니다({@link #statsFor}). 커뮤니티 모듈이 맛객 신뢰 %를
 * 계산할 때 PlaceDirectory로 읽습니다(PlaceDirectoryAdapter, 커뮤니티 TasterQuery).
 *
 * <p>관리자가 태그 이름을 바꾸면(PlaceAdminLookups) 같은 이름끼리 바뀌므로 겹친 정도는 그대로라 다시 계산하지 않습니다.
 */
@Service
public class TasteTrustService {
    /**
     * 한 맛집에서 한 계정과 그 맛집에 기록·별로였어요를 남긴 다른 계정마다의 몫입니다. 자리표시자는 차례로 맛집 ID 둘, 계정 ID 하나입니다.
     * 계정마다 장소 하나에 기록은 하나(uk_restaurant_records_owner_place)입니다. 처음 값을 채운 마이그레이션(taster_trust_places 만들기)과 같은
     * 계산이라 바꾸면 함께 봅니다.
     */
    private static final String CONTRIBUTIONS =
            """
            reactions AS (
                SELECT account_id, record_id, false AS disliked FROM restaurant_records WHERE place_id = ?
                UNION ALL
                SELECT account_id, NULL, true FROM user_place_dislikes WHERE place_id = ?
            ),
            people AS (
                SELECT account_id, (array_agg(record_id) FILTER (WHERE record_id IS NOT NULL))[1] AS record_id,
                       bool_or(disliked) AS disliked
                FROM reactions
                GROUP BY account_id
            ),
            contributions AS (
                SELECT other.account_id AS other_account_id,
                       me.record_id IS NOT NULL AND other.record_id IS NOT NULL AS agreed,
                       (me.record_id IS NOT NULL AND other.disliked)::int
                           + (me.disliked AND other.record_id IS NOT NULL)::int AS conflict_count,
                       me.record_id, other.record_id AS other_record_id
                FROM people me
                JOIN people other ON other.account_id <> me.account_id
                WHERE me.account_id = ?
            ),
            scored AS (
                SELECT c.other_account_id, c.agreed, c.conflict_count,
                       CASE WHEN c.agreed THEN (
                           SELECT CASE WHEN count(*) > 0
                                       THEN round(count(*) FILTER (WHERE named.mine AND named.theirs)::numeric / count(*), 12) END
                           FROM (
                               SELECT l.name, bool_or(l.record_id = c.record_id) AS mine,
                                      bool_or(l.record_id = c.other_record_id) AS theirs
                               FROM (
                                   SELECT record_id, tag_name AS name FROM restaurant_record_tags
                                   WHERE record_id IN (c.record_id, c.other_record_id)
                                   UNION
                                   SELECT record_id, condition_name FROM restaurant_record_visit_conditions
                                   WHERE record_id IN (c.record_id, c.other_record_id)
                               ) l
                               GROUP BY l.name
                           ) named
                       ) END AS tag_similarity
                FROM contributions c
                WHERE c.agreed OR c.conflict_count > 0
            )""";

    private final JdbcTemplate jdbc;

    public TasteTrustService(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 나와 같은 맛집에 반응을 남긴 계정마다의 재료입니다(계정 ID 순). 같은 맛집 태그 일치는 둘 다 기록하고 무언가 고른 맛집의 평균이고,
     * 그런 맛집이 없으면 null입니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<TrustStats> statsFor(UUID accountId) {
        return jdbc.query(
                """
                SELECT other_account_id, count(*) FILTER (WHERE agreed) AS agreed_count,
                       sum(conflict_count) AS conflict_count, round(avg(tag_similarity) * 100)::int AS tag_match_percent
                FROM taster_trust_places
                WHERE account_id = ?
                GROUP BY other_account_id
                ORDER BY other_account_id
                """,
                (rs, row) -> new TrustStats(
                        rs.getObject("other_account_id", UUID.class),
                        rs.getInt("agreed_count"),
                        rs.getInt("conflict_count"),
                        rs.getObject("tag_match_percent", Integer.class)),
                accountId);
    }

    /**
     * 그 계정이 그 맛집에 남긴 기록·별로였어요가 바뀐 뒤(같은 트랜잭션 안) 부릅니다. 그 맛집의 두 방향 줄을 지우고 지금 반응으로 다시
     * 씁니다. 같은 맛집을 동시에 바꾸는 두 요청이 서로의 반응을 못 본 채 쓰지 않도록 맛집 행을 잠가 차례로 처리합니다(뒤 요청은 앞
     * 요청이 끝난 뒤의 반응으로 다시 셈). 기록 저장(PlaceRecordService)·별로였어요(PlaceLikeService)가 부릅니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void refresh(UUID accountId, UUID placeId) {
        jdbc.queryForList(
                "SELECT place_id FROM restaurant_places WHERE place_id = ? FOR NO KEY UPDATE", UUID.class, placeId);
        forget(accountId, placeId);
        jdbc.update(
                """
                WITH %s
                INSERT INTO taster_trust_places (account_id, place_id, other_account_id, agreed, conflict_count, tag_similarity)
                SELECT ?::uuid, ?::uuid, other_account_id, agreed, conflict_count, tag_similarity FROM scored
                UNION ALL
                SELECT other_account_id, ?::uuid, ?::uuid, agreed, conflict_count, tag_similarity FROM scored
                """
                        .formatted(CONTRIBUTIONS),
                placeId,
                placeId,
                accountId,
                accountId,
                placeId,
                placeId,
                accountId);
    }

    /** 탈퇴한 계정이 낀 줄을 두 방향 모두 지웁니다(AccountDataService.deleteAll, 기록을 지우기 전에 부름). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void forgetAccount(UUID accountId) {
        forget(accountId, null);
    }

    /**
     * 그 계정의 줄(placeId가 있으면 그 맛집 줄만)과 그 맞은편 줄을 지웁니다. 맞은편은 내 줄의 기본 키를 뒤집어 찾으므로 따로 색인이
     * 없어도 됩니다.
     */
    private void forget(UUID accountId, UUID placeId) {
        jdbc.update(
                """
                DELETE FROM taster_trust_places theirs
                USING taster_trust_places mine
                WHERE mine.account_id = ? AND (?::uuid IS NULL OR mine.place_id = ?)
                  AND theirs.account_id = mine.other_account_id AND theirs.place_id = mine.place_id
                  AND theirs.other_account_id = mine.account_id
                """,
                accountId,
                placeId,
                placeId);
        jdbc.update(
                "DELETE FROM taster_trust_places WHERE account_id = ? AND (?::uuid IS NULL OR place_id = ?)",
                accountId,
                placeId,
                placeId);
    }
}
