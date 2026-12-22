package kr.matdagong.place.trust;

import java.util.Collection;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.trust.TrustFormula;

/**
 * 보는 사람과 기록한 맛객 사이의 관계(구독·취향 %·신뢰 %·신뢰 등급)를 장소 SQL 안에서 내는 CTE 조각입니다(2026-12-22 점검 3·4번). 발견
 * 목록·지도 핀(PlaceDiscoverService)과 내 지도·최근 본 곳의 대표 맛객(PlaceSummaryLoader 호출부)이 추천순·대표 맛객을 서버에서 정할 때
 * 씁니다. 식은 맛객 탭과 같은 공통 TrustFormula이고, 재료는 장소 DB의 taster_profile_tags(취향 태그 복사본)·taster_trust_places(같은
 * 맛집 경험)와 커뮤니티 모듈이 알려 준 내 구독 목록입니다.
 *
 * <p>쓰는 순서: {@link #prefix}(WITH 바로 뒤) → 맛객 계정 ID 한 칸(account_id)을 가진 CTE를 만든 뒤 {@link #affinity}로 affinity CTE를
 * 붙입니다. affinity 칼럼은 account_id·match_score·trust_score·trust_level·subscribed·trusted입니다.
 */
public final class TasterAffinity {
    private TasterAffinity() {}

    /**
     * 내 취향 태그(my_tags·my_groups), 내 같은 맛집 경험(trust_agg, TasteTrustService.statsFor와 같은 계산), 내 구독(subs) CTE입니다.
     * 뒤에 쉼표가 붙습니다. viewerId가 null(로그인하지 않은 공개 보기)이면 모두 비어 관계 값이 없습니다.
     */
    public static Sql prefix(UUID viewerId, Collection<UUID> subscribed) {
        return new Sql()
                .add(
                        TrustFormula.myTags("taster_profile_tags", "selected.tag_group")
                                + """
                                trust_agg AS (
                                    SELECT other_account_id AS account_id, count(*) FILTER (WHERE agreed) AS agreed_count,
                                           sum(conflict_count)::int AS conflict_count,
                                           round(avg(tag_similarity) * 100)::int AS tag_percent
                                    FROM taster_trust_places WHERE account_id = ?::uuid
                                    GROUP BY other_account_id
                                ),
                                subs AS (SELECT DISTINCT unnest(?::uuid[]) AS account_id),
                                """,
                        viewerId,
                        viewerId,
                        JdbcArrays.uuidParam(subscribed));
    }

    /**
     * authors CTE(account_id 칼럼)의 맛객마다 관계 값을 붙인 affinity CTE입니다. 뒤에 쉼표가 붙습니다.
     *
     * @param authors 맛객 계정 ID를 담은 CTE 이름(코드의 고정 이름)
     */
    public static String affinity(OperationSettings settings, String authors) {
        return """
                affinity_base AS (
                    SELECT au.account_id, %1$s AS match_score,
                           COALESCE(tr.agreed_count, 0) AS agreed_count, COALESCE(tr.conflict_count, 0) AS conflict_count,
                           tr.tag_percent,
                           EXISTS (SELECT 1 FROM subs s WHERE s.account_id = au.account_id) AS subscribed
                    FROM %2$s au
                    LEFT JOIN trust_agg tr ON tr.account_id = au.account_id
                    LEFT JOIN LATERAL %3$s ta ON true
                ),
                affinity_scored AS (SELECT b.*, %4$s AS trust_score FROM affinity_base b),
                affinity AS (
                    SELECT l.*, COALESCE(l.trust_level = 'TRUSTED', false) AS trusted
                    FROM (SELECT s.*, %5$s AS trust_level FROM affinity_scored s) l
                ),
                """
                .formatted(
                        TrustFormula.matchScore("ta.match_score"),
                        authors,
                        TrustFormula.matchScoreLateral("taster_profile_tags", "au.account_id"),
                        TrustFormula.trustScore(settings, "b"),
                        TrustFormula.trustLevel(settings, "s"));
    }

    /**
     * 장소 하나의 기록 가운데 카드 대표로 세울 순서입니다(alias 표에 affinity 칼럼과 reg_dt·record_id가 있어야 함). 믿고 가는 맛객(쌓인
     * 신뢰 % → 취향 %) → 구독한 맛객(최신) → 취향 %가 높은 맛객 → 최신 기록 순입니다. 그동안 화면 discoverModel.leadTaster가 하던 순서와
     * 같습니다(믿고 가는 맛객끼리는 models/trust compareByTrust).
     */
    public static String leadOrder(String alias) {
        return """
                %1$s.trusted DESC,
                CASE WHEN %1$s.trusted THEN %1$s.trust_score END DESC NULLS LAST,
                CASE WHEN %1$s.trusted THEN COALESCE(%1$s.match_score, 0) END DESC NULLS LAST,
                %1$s.subscribed DESC,
                CASE WHEN %1$s.subscribed THEN 0 ELSE COALESCE(%1$s.match_score, 0) END DESC,
                %1$s.reg_dt DESC, %1$s.record_id DESC"""
                .formatted(alias);
    }

    /**
     * 지도 핀 가운데 얼굴로 세울 순서입니다. 구독한 맛객이 있으면 그중(믿고 가는 맛객 → 최신), 없으면 믿고 가는 맛객 → 최신 기록 순입니다
     * (그동안 화면 components/mapMarkers createPlaceMarker가 하던 순서).
     */
    public static String faceOrder(String alias) {
        return """
                %1$s.subscribed DESC, %1$s.trusted DESC,
                CASE WHEN %1$s.trusted THEN %1$s.trust_score END DESC NULLS LAST,
                CASE WHEN %1$s.trusted THEN COALESCE(%1$s.match_score, 0) END DESC NULLS LAST,
                %1$s.reg_dt DESC, %1$s.record_id DESC"""
                .formatted(alias);
    }

    /** 추천순 대표 점수: 대표 맛객의 신뢰 %, 없으면 취향 %, 둘 다 없으면 0(그동안 화면 discoverModel.leadScoreOf). */
    public static String leadScore(String alias) {
        return "COALESCE(%1$s.trust_score, %1$s.match_score, 0)".formatted(alias);
    }
}
