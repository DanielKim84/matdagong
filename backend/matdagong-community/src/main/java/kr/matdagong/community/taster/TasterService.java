package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.module.PlaceDirectory.AreaMatch;
import kr.matdagong.common.module.PlaceDirectory.TrustStats;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileModels.ActivityScope;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.subscription.SubscriptionQueries;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다른 맛객을 보여 줍니다. 맛객 탭은 서버가 공개 기록이 있는 맛객 중에서 조건(검색어·구독 여부·분야·지역)대로 고르고 정렬(추천순·
 * 구독자순·기록순)해 20명씩 나눠 보냅니다({@link #browse}, 2026-12-18 점검 1번 사용자 결정: 화면이 전체를 받아 거르거나 최대 몇 명으로
 * 자르지 않음). 기록 카드·지도 핀·피드·구독 목록의 작성자 정보는 화면에 보이는 맛객만 묻고({@link #tasters}), 맛객 프로필은 한 명만
 * 읽습니다({@link #taster}). 신고가 쌓여 가려진 맛객은 빼고, 로그인하지 않은 공개 보기({@link #publicTasters})도 같은 SQL·같은 응답
 * 모양을 씁니다. 값 계산은 TasterQuery에 있습니다.
 *
 * <p>구독자 수에 만료된 구독이 섞이지 않도록 만료 회차를 먼저 정리하므로 모두 쓰기 트랜잭션으로 실행합니다.
 */
@Service
public class TasterService {
    /** 화면에 보이는 맛객만 물을 때 한 번에 물을 수 있는 수입니다. 넘으면 컨트롤러가 400으로 막습니다(shared/app-rules.json). */
    public static final int MAX_IDS = AppRules.LIST_TASTER_IDS_MAX;

    /** 맛객 탭 한 묶음 수입니다(앱 목록 공통 수). */
    static final int PAGE_SIZE = ListSlice.APP_PAGE_SIZE;

    static final String INVALID_CURSOR = "목록 위치를 확인해 주세요.";

    /**
     * 보는 사람과 그 사람에 맞춘 장소 DB 재료입니다(TasterController가 커뮤니티 트랜잭션 전에 받음). trust는 계정별 같은 맛집 경험
     * (PlaceDirectory.trustStats), avoided는 보는 사람이 피하는 장소에 맛객마다 남긴 공개 기록 수(PlaceDirectory.avoidedRecordCounts)입니다.
     * 로그인하지 않은 공개 보기는 {@link #ANONYMOUS}입니다.
     */
    public record Viewer(UUID accountId, Map<UUID, TrustStats> trust, Map<UUID, PublicRecordCounts> avoided) {
        static final Viewer ANONYMOUS = new Viewer(null, Map.of(), Map.of());

        /** 장소 DB 재료 없이 보는 사람만 정합니다(신뢰·피하는 장소를 따지지 않음). */
        public static Viewer of(UUID accountId) {
            return new Viewer(accountId, Map.of(), Map.of());
        }
    }

    private final JdbcTemplate jdbc;
    private final OperationSettings settings;

    public TasterService(@CommunityDatabase JdbcTemplate jdbc, OperationSettings settings) {
        this.jdbc = jdbc;
        this.settings = settings;
    }

    /**
     * 맛객 탭 한 묶음입니다. 나와 가려진 맛객은 빼고, 공개 기록이 있는(피하는 장소의 기록을 빼고도 남는) 맛객만 담습니다.
     *
     * <p>둘러보기 첫 묶음에는 큰 "추천 맛객" 카드에 둘 한 명(featured)을 함께 담습니다: 같은 조건·같은 순서에서 아직 구독하지 않은 맛객
     * 가운데 맨 앞입니다(2026-12-28: 이미 구독한 맛객을 추천하지 않게. 보드 적용 전에는 추천이 구독 안 한 맛객만이었음). 그 맛객이 목록
     * 뒤쪽이라 첫 묶음에 없으면 한 명만 따로 읽습니다. 검색·이어 받는 묶음·"구독 중"만 볼 때·조건에 드는 구독 안 한 맛객이 없을 때는 null입니다.
     *
     * @param scopeCounts 내 주변·내 지역을 골랐을 때 그 범위 안 기록 수(장소 모듈 PlaceDirectory.scopedRecordCounts). 다른 범위면 빈 값
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public BrowsePage browse(Viewer viewer, BrowseRequest request, Map<UUID, Integer> scopeCounts) {
        String[] words = LikePatterns.containsEachWord(request.query());
        boolean searching = words.length > 0;
        TasterSort sort = request.sortOrDefault();
        List<String> keys = searching ? searchKeys() : sortKeys(sort);
        TasterScope scope = searching ? TasterScope.ALL : request.scopeOrDefault();
        boolean scoped = scope == TasterScope.NEARBY || scope == TasterScope.MY_AREA;
        Sql sql = TasterQuery.tasters(
                settings,
                viewer,
                "p.account_id <> ?",
                new Object[] {viewer.accountId()},
                true,
                scoped ? scopeCounts : Map.of());

        // 안쪽: 조건에 드는 맛객과 정렬 열쇠, 조건에 드는 전체 수. 바깥: 이어 볼 위치 뒤에서 한 묶음을 자른 뒤 사진·태그 배열을 붙입니다.
        // featured_id: 조건에 드는 맛객을 구독 안 한 맛객 먼저, 그 안에서 목록과 같은 순서로 놓았을 때 맨 앞(모두 구독 중이면 null).
        String order = orderBy(keys.size());
        sql.add(("SELECT p.*, %s, %s FROM (SELECT listed.*, first_value(CASE WHEN listed.is_subscribed THEN NULL"
                        + " ELSE listed.account_id END) OVER (ORDER BY listed.is_subscribed, %s) AS featured_id"
                        + " FROM (SELECT p.*, ")
                .formatted(ProfileQueries.COVER_PHOTO_IDS, ProfileQueries.PROFILE_TAG_NAMES, order));
        for (int index = 0; index < keys.size(); index++) {
            String key = keys.get(index);
            if (key.equals(NAME_HIT)) sql.add("(p.nickname ILIKE ALL (?::text[]))::int", (Object) words);
            else sql.add(key);
            sql.add(" AS k" + index + ", ");
        }
        sql.add(SUBSCRIBED + " AS is_subscribed, ", viewer.accountId());
        sql.add(
                """
                count(*) OVER () AS total_count,
                (SELECT COALESCE(bool_or(b.activity_scope IN ('TRAVEL', 'BOTH')), false) FROM tasters b
                 WHERE b.record_count > 0) AS has_travelers
                FROM tasters p WHERE p.record_count > 0""");
        if (searching) {
            sql.add(
                    " AND " + TasterQuery.SEARCH_TEXT + " ILIKE ALL (?::text[])",
                    AppRules.REGION_SIDO_NAMES.toArray(String[]::new),
                    AppRules.REGION_SIDO_SHORT_NAMES.toArray(String[]::new),
                    words);
        } else {
            filters(sql, viewer, request, scope);
        }
        sql.add(") listed");
        BrowseCursor cursor = BrowseCursor.parse(request.cursor(), keys.size());
        if (cursor != null) {
            sql.add(" WHERE (");
            for (int index = 0; index < keys.size(); index++) sql.add("k" + index + ", ");
            sql.add("account_id) < (");
            for (int value : cursor.keys()) sql.add("?, ", value);
            sql.add("?::uuid)", cursor.accountId());
        }
        sql.add(" ORDER BY " + order + " LIMIT ?) p ORDER BY " + order, PAGE_SIZE + 1);

        List<Row> rows =
                jdbc.query(sql.text(), (rs, row) -> new Row(view(rs), keyValues(rs, keys.size()), rs), sql.args());
        ListSlice<Row> slice = ListSlice.of(rows, PAGE_SIZE, last -> BrowseCursor.encode(last.keys(), last.view()));
        int total = rows.isEmpty() ? 0 : rows.getFirst().totalCount();
        boolean hasTravelers =
                rows.isEmpty() ? hasTravelers(viewer) : rows.getFirst().hasTravelers();
        List<TasterView> items = slice.items().stream().map(Row::view).toList();
        return new BrowsePage(
                items,
                slice.nextCursor(),
                total,
                hasTravelers,
                featured(viewer, request, searching || cursor != null, rows, items, scoped ? scopeCounts : Map.of()));
    }

    /** browse의 featured: 첫 줄이 알려 준 맛객(featured_id)을 받은 묶음에서 찾고, 없으면 그 한 명만 읽습니다. */
    private TasterView featured(
            Viewer viewer,
            BrowseRequest request,
            boolean skipped,
            List<Row> rows,
            List<TasterView> items,
            Map<UUID, Integer> scopeCounts) {
        if (skipped || rows.isEmpty() || request.subscriptionOrDefault() == SubscriptionFilter.SUBSCRIBED) return null;
        UUID featuredId = rows.getFirst().featuredId();
        if (featuredId == null) return null;
        String id = featuredId.toString();
        return items.stream()
                .filter(view -> view.tasterId().equals(id))
                .findFirst()
                .orElseGet(() -> tasters(viewer, List.of(featuredId), scopeCounts).stream()
                        .findFirst()
                        .orElse(null));
    }

    /**
     * 화면에 보이는 맛객(기록 작성자·구독한 맛객·나를 구독한 사람)만 요청한 순서대로 읽습니다. 프로필이 없거나 가려진 맛객은 빠지고,
     * 같은 ID를 여러 번 보내도 한 번만 담습니다. 공개 기록이 없는 맛객도 담고 recordCount가 0입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<TasterView> tasters(Viewer viewer, Collection<UUID> accountIds) {
        return tasters(viewer, accountIds, Map.of());
    }

    /** tasters에 내 주변·내 지역 안 기록 수(scopeCounts)를 함께 붙여 읽습니다(맛객 탭 추천 맛객 한 명). */
    private List<TasterView> tasters(Viewer viewer, Collection<UUID> accountIds, Map<UUID, Integer> scopeCounts) {
        if (accountIds.isEmpty()) return List.of();
        Sql sql = TasterQuery.tasters(
                        settings,
                        viewer,
                        "p.account_id = ANY(?::uuid[])",
                        new Object[] {JdbcArrays.uuidParam(accountIds)},
                        false,
                        scopeCounts)
                .add("SELECT p.*, %s, %s FROM tasters p"
                        .formatted(ProfileQueries.COVER_PHOTO_IDS, ProfileQueries.PROFILE_TAG_NAMES));
        Map<String, TasterView> byId = jdbc.query(sql.text(), (rs, row) -> view(rs), sql.args()).stream()
                .collect(Collectors.toMap(TasterView::tasterId, Function.identity()));
        return accountIds.stream()
                .distinct()
                .map(id -> byId.get(id.toString()))
                .filter(Objects::nonNull)
                .toList();
    }

    /** 맛객 프로필 한 명입니다. 없거나 가려졌으면 비어 있습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public Optional<TasterView> taster(Viewer viewer, UUID accountId) {
        return tasters(viewer, List.of(accountId)).stream().findFirst();
    }

    /**
     * 로그인하지 않은 사람이 공유 링크로 연 맛객 프로필·기록 작성자 이름과 사진입니다(PublicTasterController). 로그인한 응답과 같은
     * TasterView이고, 보는 사람과 견주는 값(matchScore·trustScore·trustLevel)은 null입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public List<TasterView> publicTasters(Collection<UUID> accountIds) {
        return tasters(Viewer.ANONYMOUS, accountIds);
    }

    /**
     * 맛객 탭 거르기입니다. 지역: 내 주변은 그 범위 안 기록이 있는 맛객, 내 지역은 내 활동 지역 안에 기록이 있거나 활동 지역이 내 지역과
     * 겹치는 맛객(여행 위주 제외), 여행은 활동 범위가 여행·둘 다인 맛객입니다. 분야: 고른 분야이거나 반반(BOTH)인 맛객입니다.
     */
    private static void filters(Sql sql, Viewer viewer, BrowseRequest request, TasterScope scope) {
        switch (request.focusOrDefault()) {
            case RESTAURANT -> sql.add(" AND p.kind IN ('RESTAURANT', 'BOTH')");
            case CAFE_DESSERT -> sql.add(" AND p.kind IN ('CAFE_DESSERT', 'BOTH')");
            case ALL -> {}
        }
        switch (scope) {
            case NEARBY -> sql.add(" AND p.scope_record_count > 0");
            case MY_AREA -> {
                List<AreaMatch> areas = request.areaMatches();
                sql.add(" AND (p.scope_record_count > 0");
                if (!areas.isEmpty()) {
                    // 글 묶음(""")은 줄 앞 공백을 지우므로 앞 칸과 띄우는 공백을 따로 붙입니다.
                    sql.add(
                            " "
                                    + """
                            OR (p.activity_scope <> 'TRAVEL' AND EXISTS (
                                SELECT 1 FROM unnest(p.activity_regions) region
                                CROSS JOIN LATERAL regexp_split_to_array(btrim(region), '\\s+') AS split(tw)
                                WHERE""");
                    for (int index = 0; index < areas.size(); index++) {
                        AreaMatch area = areas.get(index);
                        String[] parts = area.parts().toArray(String[]::new);
                        sql.add(
                                (index == 0 ? " " : " OR ") + TasterQuery.REGION_OVERLAP,
                                area.sidoNames().toArray(String[]::new),
                                parts,
                                parts);
                    }
                    sql.add("))");
                }
                sql.add(")");
            }
            case TRAVEL -> sql.add(" AND p.activity_scope IN ('TRAVEL', 'BOTH')");
            case ALL -> {}
        }
        if (request.isTasteOrTrustOnly()) {
            sql.add(" AND (" + TasterQuery.MATCH + " > 0 OR p.trust_level = 'TRUSTED')");
        }
        switch (request.subscriptionOrDefault()) {
            case SUBSCRIBED -> sql.add(" AND " + SUBSCRIBED, viewer.accountId());
            case UNSUBSCRIBED -> sql.add(" AND NOT " + SUBSCRIBED, viewer.accountId());
            case ALL -> {}
        }
    }

    /** 보는 사람이 지금 이용 중인 구독으로 구독 중인 맛객인지(자리표시자는 보는 사람 ID, 끝난 회차는 정리 전이어도 뺌). */
    private static final String SUBSCRIBED =
            "EXISTS (SELECT 1 FROM user_subscriptions mine WHERE mine.subscriber_id = ?"
                    + " AND mine.target_account_id = p.account_id AND " + SubscriptionQueries.isCurrent("mine") + ")";

    /** 검색 정렬 맨 앞 칸 표시입니다. 닉네임에 검색어가 모두 든 맛객이 먼저입니다(검색어 배열을 바인딩하므로 따로 만듦). */
    private static final String NAME_HIT = "NAME_HIT";

    /**
     * 정렬 열쇠(모두 큰 것부터)입니다. 같으면 다음 열쇠, 끝까지 같으면 계정 ID 순입니다. 추천순은 믿고 가는 맛객 → 쌓인 신뢰 % → 취향 % →
     * 입맛 다름(맨 뒤) 다음 구독자 → 기록 수, 구독자순은 구독자 → 기록 수, 기록순은 범위 안 기록 수(내 주변·내 지역) → 전체 기록 수 → 구독자
     * 순입니다(그동안 화면 tasterData filterBrowseTasters가 하던 순서).
     */
    private static List<String> sortKeys(TasterSort sort) {
        return switch (sort) {
            case TASTE -> List.of(
                    TasterQuery.TIER,
                    TasterQuery.SETTLED_TRUST,
                    TasterQuery.MATCH,
                    TasterQuery.SUBSCRIBERS,
                    TasterQuery.RECORDS);
            case SUBSCRIBERS -> List.of(TasterQuery.SUBSCRIBERS, TasterQuery.RECORDS);
            case RECORDS -> List.of(TasterQuery.SCOPE_RECORDS, TasterQuery.RECORDS, TasterQuery.SUBSCRIBERS);
        };
    }

    /** 검색은 이름으로 찾는 일이 가장 많아 닉네임이 맞는 맛객을 먼저, 그 안에서는 추천순입니다(보드 08-02). */
    private static List<String> searchKeys() {
        List<String> keys = new ArrayList<>();
        keys.add(NAME_HIT);
        keys.addAll(sortKeys(TasterSort.TASTE));
        return keys;
    }

    private static String orderBy(int keyCount) {
        StringBuilder order = new StringBuilder();
        for (int index = 0; index < keyCount; index++)
            order.append("k").append(index).append(" DESC, ");
        return order.append("account_id DESC").toString();
    }

    /** 공개 기록이 있는 다른 맛객 중 여행 맛객이 있는지입니다. 조건에 드는 맛객이 없어 목록에서 알 수 없을 때만 따로 묻습니다. */
    private boolean hasTravelers(Viewer viewer) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                """
                SELECT EXISTS (
                    SELECT 1 FROM user_profiles p JOIN taster_record_stats st ON st.account_id = p.account_id
                    WHERE p.account_id <> ?::uuid AND p.activity_scope IN ('TRAVEL', 'BOTH') AND NOT %s
                )
                """
                        .formatted(ProfileQueries.hiddenFromOthers("p.account_id")),
                Boolean.class,
                viewer.accountId()));
    }

    private static int[] keyValues(ResultSet rs, int keyCount) throws SQLException {
        int[] values = new int[keyCount];
        for (int index = 0; index < keyCount; index++) values[index] = rs.getInt("k" + index);
        return values;
    }

    /** TasterQuery.tasters의 맛객 줄에 배경 사진·프로필 태그 배열을 붙인 줄을 읽습니다. */
    private static TasterView view(ResultSet rs) throws SQLException {
        UUID accountId = rs.getObject("account_id", UUID.class);
        String kind = rs.getString("kind");
        String level = rs.getString("trust_level");
        return new TasterView(
                accountId.toString(),
                rs.getString("nickname"),
                ProfileQueries.avatarUrl(rs, accountId),
                rs.getInt("avatar_variant"),
                ProfileQueries.coverUrls(rs, accountId),
                ActivityScope.valueOf(rs.getString("activity_scope")),
                JdbcArrays.strings(rs, "activity_regions"),
                rs.getString("intro"),
                rs.getInt("subscriber_count"),
                JdbcArrays.strings(rs, "profile_tags"),
                rs.getInt("record_count"),
                kind == null ? null : TasterKind.valueOf(kind),
                rs.getObject("scope_record_count", Integer.class),
                rs.getObject("match_score", Integer.class),
                rs.getObject("trust_score", Integer.class),
                level == null ? null : TrustLevel.valueOf(level));
    }

    /** 맛객 탭 한 줄과 그 정렬 열쇠·전체 수입니다. */
    private record Row(TasterView view, int[] keys, int totalCount, boolean hasTravelers, UUID featuredId) {
        Row(TasterView view, int[] keys, ResultSet rs) throws SQLException {
            this(
                    view,
                    keys,
                    rs.getInt("total_count"),
                    rs.getBoolean("has_travelers"),
                    rs.getObject("featured_id", UUID.class));
        }
    }

    /**
     * 맛객 탭 이어 볼 위치입니다. 앞 묶음 마지막 맛객의 정렬 열쇠 값들과 계정 ID를 쉼표로 이어 주고받습니다(정렬이 바뀌면 열쇠 수가 달라
     * 400). 시각 대신 열쇠를 쓰는 것은 정렬이 보는 사람마다 달라서입니다.
     */
    private record BrowseCursor(int[] keys, UUID accountId) {
        static String encode(int[] keys, TasterView view) {
            StringBuilder value = new StringBuilder();
            for (int key : keys) value.append(key).append(',');
            return value.append(view.tasterId()).toString();
        }

        static BrowseCursor parse(String value, int keyCount) {
            if (value == null || value.isBlank()) return null;
            String[] parts = value.split(",", -1);
            if (parts.length != keyCount + 1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
            try {
                int[] keys = new int[keyCount];
                for (int index = 0; index < keyCount; index++) keys[index] = Integer.parseInt(parts[index]);
                return new BrowseCursor(keys, UUID.fromString(parts[keyCount]));
            } catch (IllegalArgumentException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
            }
        }
    }
}
