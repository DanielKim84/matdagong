package kr.matdagong.community.taster;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.trust.TrustFormula;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.subscription.SubscriptionQueries;
import kr.matdagong.community.taster.TasterService.Viewer;

/**
 * 맛객 목록 SQL을 만듭니다. 맛객 탭 둘러보기·화면에 보이는 맛객만 묻기·한 명·공개 보기(TasterService)가 모두 이 SQL로 같은 값을 냅니다.
 * 보는 사람과 견주는 값(취향 %·신뢰 %·등급)과 공개 기록 숫자(기록 수·분야)를 SQL 안에서 계산하므로 맛객 탭이 조건·정렬을 DB에서 적용하고
 * 20명씩 잘라 보낼 수 있습니다(2026-12-18 점검 1·8번, 화면이 전체 목록을 받아 거르던 것을 바꿈).
 *
 * <ul>
 *   <li>취향 %·신뢰 %·등급: 식은 공통 TrustFormula에 있고(장소 모듈 발견 목록·지도 핀도 같은 식), 여기서는 커뮤니티 표(user_profile_tags,
 *       taste_tags)와 장소 모듈이 저장할 때 갱신해 둔 같은 맛집 경험 재료(PlaceDirectory.trustStats)를 넣습니다. 비중·등급 기준은 관리자
 *       "운영 설정"의 맛객 신뢰 값입니다(점검 14번, 처음 값 50·30·20, 5곳, 80%, 10%).
 *   <li>기록 수·분야: 커뮤니티 집계 표 taster_record_stats(장소 모듈이 저장할 때 적어 둠)에서 보는 사람이 피하는 장소의 기록 수를 뺍니다.
 * </ul>
 * 보는 사람마다 다른 재료(신뢰 재료·피하는 장소 기록 수·내 주변·내 지역 수)는 장소 모듈에서 받아 배열로 넘깁니다(unnest).
 */
final class TasterQuery {
    /** 맛객 한 명의 지금 이용 중인 구독자 수 SQL 조각입니다(끝난 회차는 정리 전이어도 뺌, SubscriptionQueries). */
    private static final String SUBSCRIBER_COUNT =
            "(SELECT count(*) FROM user_subscriptions s WHERE s.target_account_id = p.account_id AND "
                    + SubscriptionQueries.isCurrent("s") + ")";

    /**
     * 보는 사람이 차단한 맛객을 빼는 조건입니다(프로필 별칭 p, ? 하나가 보는 사람 ID). 맛객 탭·ID로 묻기·프로필 한 명 모두에 붙어,
     * 차단한 맛객은 그 사람에게 없는 맛객처럼 보입니다(TasterBlockService). 로그인 없이 보기는 ID가 null이라 아무도 빠지지 않습니다.
     */
    private static final String NOT_BLOCKED = "NOT EXISTS (SELECT 1 FROM taster_blocks tb"
            + " WHERE tb.blocker_account_id = ? AND tb.blocked_account_id = p.account_id)";

    private TasterQuery() {}

    /**
     * 맛객 줄을 담은 CTE(tasters)까지의 SQL입니다. 맛객 줄에는 프로필 칼럼과 record_count·cafe_count·kind·scope_record_count·
     * subscriber_count·match_score·agreed_count·conflict_count·trust_score·trust_level이 있습니다.
     *
     * @param condition 고를 프로필 조건(코드의 고정 SQL 조각, 프로필 별칭 p). 값은 conditionArgs를 차례로 ?에 바인딩합니다.
     * @param withRecordsOnly 공개 기록 집계가 있는 맛객만 읽을지(맛객 탭 둘러보기·검색)
     * @param scopeCounts 내 주변·내 지역 안 기록 수(맛객 탭 그 범위일 때만, 아니면 빈 값)
     */
    static Sql tasters(
            OperationSettings settings,
            Viewer viewer,
            String condition,
            Object[] conditionArgs,
            boolean withRecordsOnly,
            Map<UUID, Integer> scopeCounts) {
        List<UUID> trustIds = List.copyOf(viewer.trust().keySet());
        List<UUID> avoidedIds = List.copyOf(viewer.avoided().keySet());
        List<UUID> scopedIds = List.copyOf(scopeCounts.keySet());
        return new Sql()
                .add(
                        "WITH "
                                + TrustFormula.myTags(
                                        "user_profile_tags",
                                        "(SELECT tag.tag_group FROM taste_tags tag WHERE tag.tag_id = selected.tag_id)")
                                + """
                        trust_input AS (
                            SELECT * FROM unnest(?::uuid[], ?::int[], ?::int[], ?::int[])
                                AS t(account_id, agreed_count, conflict_count, tag_percent)
                        ),
                        avoided AS (
                            SELECT * FROM unnest(?::uuid[], ?::int[], ?::int[]) AS a(account_id, record_count, cafe_count)
                        ),
                        scoped AS (SELECT * FROM unnest(?::uuid[], ?::int[]) AS s(account_id, record_count)),
                        """,
                        viewer.accountId(),
                        JdbcArrays.uuidParam(trustIds),
                        trustIds.stream()
                                .map(id -> viewer.trust().get(id).agreedCount())
                                .toArray(Integer[]::new),
                        trustIds.stream()
                                .map(id -> viewer.trust().get(id).conflictCount())
                                .toArray(Integer[]::new),
                        trustIds.stream()
                                .map(id -> viewer.trust().get(id).tagMatchPercent())
                                .toArray(Integer[]::new),
                        JdbcArrays.uuidParam(avoidedIds),
                        avoidedIds.stream()
                                .map(id -> viewer.avoided().get(id).recordCount())
                                .toArray(Integer[]::new),
                        avoidedIds.stream()
                                .map(id -> viewer.avoided().get(id).cafeCount())
                                .toArray(Integer[]::new),
                        JdbcArrays.uuidParam(scopedIds),
                        scopedIds.stream().map(scopeCounts::get).toArray(Integer[]::new))
                .add(
                        // 취향 %는 맛객마다 내 태그 수만큼 기본 키(account_id, tag_id)로 찾아 셉니다(LATERAL). 겹친 태그가 없으면 0입니다.
                        """
                        counted AS (
                            SELECT p.account_id, p.nickname, p.avatar_variant, p.profile_img_id, p.activity_scope,
                                   p.activity_regions, p.intro,
                                   GREATEST(COALESCE(st.public_record_count, 0) - COALESCE(av.record_count, 0), 0) AS record_count,
                                   GREATEST(COALESCE(st.public_cafe_count, 0) - COALESCE(av.cafe_count, 0), 0) AS cafe_count,
                                   sc.record_count AS scope_record_count,
                                   %s AS subscriber_count,
                                   %s AS match_score,
                                   COALESCE(ti.agreed_count, 0) AS agreed_count,
                                   COALESCE(ti.conflict_count, 0) AS conflict_count,
                                   ti.tag_percent
                            FROM user_profiles p
                            %s JOIN taster_record_stats st ON st.account_id = p.account_id
                            LEFT JOIN avoided av ON av.account_id = p.account_id
                            LEFT JOIN scoped sc ON sc.account_id = p.account_id
                            LEFT JOIN trust_input ti ON ti.account_id = p.account_id
                            LEFT JOIN LATERAL %s ta ON true
                            WHERE (%s) AND NOT %s AND %s
                        ),
                        """
                                .formatted(
                                        SUBSCRIBER_COUNT,
                                        TrustFormula.matchScore("ta.match_score"),
                                        withRecordsOnly ? "" : "LEFT",
                                        TrustFormula.matchScoreLateral("user_profile_tags", "p.account_id"),
                                        condition,
                                        ProfileQueries.hiddenFromOthers("p.account_id"),
                                        NOT_BLOCKED),
                        Stream.concat(Arrays.stream(conditionArgs), Stream.of(viewer.accountId()))
                                .toArray())
                .add(
                        // 신뢰 %: 재료가 없는 항목(같은 맛집 태그 일치·취향 %)은 비중에서도 뺍니다. 분야: 카페 기록이 운영 설정
                        // TASTER_CAFE_PERCENT(처음 50%)를 넘으면 카페·디저트, 식당 기록이 그 비율을 넘으면 식당, 둘 다 아니면 둘 다.
                        """
                        scored AS (
                            SELECT c.*,
                                   %s AS trust_score,
                                   CASE WHEN c.record_count <= 0 THEN NULL
                                        WHEN c.cafe_count * 100 > c.record_count * ? THEN 'CAFE_DESSERT'
                                        WHEN (c.record_count - c.cafe_count) * 100 > c.record_count * ? THEN 'RESTAURANT'
                                        ELSE 'BOTH' END AS kind
                            FROM counted c
                        ),
                        """
                                .formatted(TrustFormula.trustScore(settings, "c")),
                        settings.number(OperationSetting.TASTER_CAFE_PERCENT),
                        settings.number(OperationSetting.TASTER_CAFE_PERCENT))
                .add(
                        // 등급: 함께 다녀온 곳이 기준보다 적으면 퍼센트와 상관없이 알아 가는 중입니다(표본이 적으면 0%·100%로 흔들림).
                        """
                        tasters AS (
                            SELECT s.*,
                                   %s AS trust_level
                            FROM scored s
                        )
                        """
                                .formatted(TrustFormula.trustLevel(settings, "s")));
    }

    /** 추천순 맨 앞 칸: 믿고 가는 맛객 2, 입맛 다름 0, 나머지 1(화면 models/trust compareByTrust와 같은 순서). */
    static final String TIER = "CASE p.trust_level WHEN 'TRUSTED' THEN 2 WHEN 'DIFFERENT' THEN 0 ELSE 1 END";

    /** 추천순 둘째 칸: 함께 다녀온 곳이 쌓인(LEARNING이 아닌) 신뢰 %, 없으면 -1(화면 models/trust hasSettledTrust). */
    static final String SETTLED_TRUST =
            "CASE WHEN p.trust_level IS NOT NULL AND p.trust_level <> 'LEARNING' THEN p.trust_score ELSE -1 END";

    static final String MATCH = "COALESCE(p.match_score, 0)";
    static final String SUBSCRIBERS = "p.subscriber_count";
    static final String RECORDS = "p.record_count";
    static final String SCOPE_RECORDS = "COALESCE(p.scope_record_count, 0)";

    /**
     * 검색에서 찾는 글입니다: 닉네임 · 소개 · 활동 지역(공식 이름과 시·도만 고른 곳의 짧은 이름) · 활동 범위 이름표 · 취향 태그. 화면 카드에
     * 보이는 글(tasters/tasterData activityLabel: "여행·드라이브", "마포구 · 여행", "동네·여행")로도 찾게 합니다. 자리표시자 둘은 시·도
     * 공식 이름과 짧은 이름 배열(shared/app-rules.json region)입니다.
     */
    static final String SEARCH_TEXT =
            """
            concat_ws(' ', p.nickname, p.intro, array_to_string(p.activity_regions, ' '),
                (SELECT string_agg(sido.short_name, ' ') FROM unnest(p.activity_regions) region
                 JOIN unnest(?::text[], ?::text[]) AS sido(official_name, short_name) ON sido.official_name = btrim(region)),
                CASE p.activity_scope WHEN 'TRAVEL' THEN '여행·드라이브'
                     WHEN 'BOTH' THEN CASE WHEN cardinality(p.activity_regions) = 0 THEN '동네·여행' ELSE '여행' END END,
                (SELECT string_agg(tag.tag_name, ' ') FROM user_profile_tags selected
                 JOIN taste_tags tag ON tag.tag_id = selected.tag_id WHERE selected.account_id = p.account_id))""";

    /**
     * 내 활동 지역 하나와 맛객 활동 지역이 겹치는지(한쪽이 다른 쪽 안에 있으면 겹침, "서울"은 그 안의 "마포구"와도 겹침)입니다. 자리표시자는
     * 내 지역의 시·도 이름들, 시·도 아래 이름들(두 번)입니다. 맛객 활동 지역 낱말(tw)의 첫 낱말이 같은 시·도이고, 내 지역 아래 이름이 모두
     * 맛객 지역에 있거나 맛객 지역 아래 이름이 모두 내 지역에 있으면 겹칩니다(화면 models/region areaMatchOf와 같은 모양).
     */
    static final String REGION_OVERLAP =
            "(split.tw[1] = ANY(?::text[]) AND (split.tw @> ?::text[] OR split.tw[2:] <@ ?::text[]))";
}
