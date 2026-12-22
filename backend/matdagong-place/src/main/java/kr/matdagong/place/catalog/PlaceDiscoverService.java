package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.module.TasterDirectory.Face;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.location.GeoDistance;
import kr.matdagong.place.profile.AvoidedPlaces;
import kr.matdagong.place.profile.HiddenTasters;
import kr.matdagong.place.trust.TasterAffinity;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 발견 탭의 지도 목록·검색 결과와 지도 핀입니다(2026-12-22 점검 3번). 그동안은 지도 범위 300곳·검색 100곳(기록 많은 곳부터)까지 모든
 * 기록을 담아 보내고 화면이 거르기·정렬·대표 맛객 고르기를 했습니다. 이제 거르기(맛객 관계·음식 종류·탐색 태그·매장 이용)와 정렬
 * (추천순·가까운 순)을 SQL이 하고, 목록은 20곳씩 이어 볼 위치(cursor)로, 수는 서버가 센 전체 수로 보냅니다. 지도 핀은 목록과 같은
 * 거르기로 보이는 범위 안만, 좌표와 핀 얼굴만 따로 보냅니다(장소가 많으면 배율에 맞춘 격자로 묶음, {@link #pins}).
 *
 * <p>발견은 새 맛집을 찾는 곳이라 다른 맛객의 기록만 봅니다: 내 기록·신고로 가려진 맛객의 기록·나만 보기 기록은 세지 않고, 그런 기록만
 * 있는 곳은 빠집니다. 하트한 곳(내 지도의 가볼 곳)·별로였던 곳·폐업 표시한 가게·내가 피하는 조건을 맛객 대부분이 고른 곳(AvoidedPlaces)도
 * 뺍니다. 맛객 관계 칩을 고르면 그 관계의 기록만 남겨 수·대표 맛객·태그 거르기를 그 기록으로 합니다(맛집 상세는 모든 기록).
 */
@Service
public class PlaceDiscoverService {
    /** 목록 한 묶음 수(앱 목록 공통 수). */
    static final int PAGE_SIZE = ListSlice.APP_PAGE_SIZE;

    static final String INVALID_CURSOR = "목록 위치를 확인해 주세요.";

    private final JdbcTemplate jdbc;
    private final PlaceSummaryLoader summaries;
    private final HiddenTasters hiddenTasters;
    private final AvoidedPlaces avoidedPlaces;
    private final TasterDirectory tasters;
    private final OperationSettings settings;

    public PlaceDiscoverService(
            @PlaceDatabase JdbcTemplate jdbc,
            PlaceSummaryLoader summaries,
            HiddenTasters hiddenTasters,
            AvoidedPlaces avoidedPlaces,
            TasterDirectory tasters,
            OperationSettings settings) {
        this.jdbc = jdbc;
        this.summaries = summaries;
        this.hiddenTasters = hiddenTasters;
        this.avoidedPlaces = avoidedPlaces;
        this.tasters = tasters;
        this.settings = settings;
    }

    /**
     * 목록 한 묶음입니다. 검색어가 있으면 지역과 상관없이 가게 이름·분류·주소로 찾고(띄어 쓴 낱말마다 셋 중 한 곳에 있어야 함), 없으면
     * 받은 지도 범위 안입니다. 둘 다 없으면 빈 묶음입니다. placeId가 있으면 그 장소 한 곳(지도에서 고른 핀의 카드)만 같은 거르기로 봅니다.
     *
     * <p>추천순: 믿고 가는 맛객의 기록이 있는 곳 → 구독한 맛객 → 취향이 맞는 맛객(취향 % > 0) → 나머지, 같은 단계 안에서는 대표 맛객 점수
     * (신뢰 %, 없으면 취향 %) → 기록 수 → 가까운 곳 순입니다. 가까운 순은 거리만 봅니다(내 위치를 모르면 추천순). 그동안 화면
     * discoverModel.sortPlaces가 하던 순서와 같습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public DiscoverPage list(UUID viewerId, DiscoverRequest request) {
        String[] words = LikePatterns.containsEachWord(request.query());
        boolean searching = words.length > 0;
        UUID onlyPlace = PlaceIdentifiers.uuidOrNull(request.placeId());
        if (request.placeId() != null && onlyPlace == null) return new DiscoverPage(List.of(), null, 0, null, Map.of());
        MapArea area = searching || onlyPlace != null ? null : request.area();
        if (!searching && area == null && onlyPlace == null)
            return new DiscoverPage(List.of(), null, 0, null, Map.of());
        Cursor cursor = Cursor.parse(request.cursor());
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        DiscoverSort sort = request.sortOrDefault();

        Sql sql = filtered(viewerId, request, area, words, onlyPlace, hiddenIds);
        String distance = request.hasPosition()
                ? GeoDistance.sql("?::float8", "?::float8", "f.latitude", "f.longitude")
                : "0::float8";
        Object[] distanceArgs = request.hasPosition()
                ? new Object[] {request.latitude(), request.latitude(), request.longitude()}
                : new Object[0];
        // 이어 볼 위치는 정렬 열쇠 네 칸과 장소 ID입니다. 추천순은 (단계, −대표 점수, −기록 수, 거리), 가까운 순은 (거리, 0, 0, 0)이고 모두
        // 작은 쪽부터 놓습니다. 전체 수·범위는 이어 볼 위치로 자르기 전에 셉니다.
        if (sort == DiscoverSort.DISTANCE) {
            sql.add(
                    ", keyed AS (SELECT f.*, " + distance
                            + " AS k0, 0::float8 AS k1, 0::float8 AS k2, 0::float8 AS k3,",
                    distanceArgs);
        } else {
            sql.add(
                    ", keyed AS (SELECT f.*, f.priority::float8 AS k0, -f.lead_score::float8 AS k1,"
                            + " -f.record_count::float8 AS k2, " + distance + " AS k3,",
                    distanceArgs);
        }
        sql.add(
                """
                 count(*) OVER () AS total_count,
                 min(f.latitude) OVER () AS min_latitude, max(f.latitude) OVER () AS max_latitude,
                 min(f.longitude) OVER () AS min_longitude, max(f.longitude) OVER () AS max_longitude
                FROM filtered f)
                SELECT * FROM keyed""");
        if (cursor != null) {
            sql.add(
                    " WHERE (k0, k1, k2, k3, place_id) > (?, ?, ?, ?, ?::uuid)",
                    cursor.keys()[0],
                    cursor.keys()[1],
                    cursor.keys()[2],
                    cursor.keys()[3],
                    cursor.placeId());
        }
        sql.add(" ORDER BY k0, k1, k2, k3, place_id LIMIT ?", PAGE_SIZE + 1);

        List<ListedRow> rows = jdbc.query(
                sql.text(),
                (rs, row) -> new ListedRow(
                        new PlaceSummaryLoader.Row(
                                rs.getObject("place_id", UUID.class),
                                rs.getObject("lead_record_id", UUID.class),
                                null,
                                rs.getInt("record_count")),
                        new double[] {rs.getDouble("k0"), rs.getDouble("k1"), rs.getDouble("k2"), rs.getDouble("k3")},
                        rs.getInt("total_count"),
                        new MapArea(
                                rs.getDouble("min_latitude"),
                                rs.getDouble("min_longitude"),
                                rs.getDouble("max_latitude"),
                                rs.getDouble("max_longitude"))),
                sql.args());
        ListSlice<ListedRow> slice = ListSlice.of(rows, PAGE_SIZE, last -> Cursor.encode(last));
        List<PlaceSummaryView> items =
                summaries.load(slice.items().stream().map(ListedRow::summary).toList(), viewerId, hiddenIds);
        boolean firstPage = cursor == null && onlyPlace == null;
        int total = rows.isEmpty() ? 0 : rows.getFirst().totalCount();
        MapArea bounds = firstPage && !rows.isEmpty() ? rows.getFirst().bounds() : null;
        Map<String, Integer> tagCounts = firstPage && !searching ? tagCounts(viewerId, area, hiddenIds) : Map.of();
        return new DiscoverPage(items, slice.nextCursor(), total, bounds, tagCounts);
    }

    /**
     * 지도 핀입니다. 목록과 같은 거르기로 받은 지도 범위(필수) 안의 장소만 봅니다(검색어가 있어도 지도에는 보이는 곳만). 배율에 맞춰
     * 격자로 묶는 규칙은 내 지도와 같은 MapPinGrid입니다. 핀 얼굴은 커뮤니티 맛객 정보에서 한 번에 받습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public DiscoverPins pins(UUID viewerId, DiscoverRequest request) {
        MapArea area = request.area();
        if (area == null) return new DiscoverPins(List.of(), List.of());
        String[] words = LikePatterns.containsEachWord(request.query());
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        MapPinGrid grid = MapPinGrid.of(request.zoomLevel());
        Sql sql = grid.appendTo(filtered(viewerId, request, area, words, null, hiddenIds), "filtered");

        List<PinRow> rows = jdbc.query(
                sql.text(),
                (rs, row) -> new PinRow(
                        rs.getObject("place_id", UUID.class),
                        rs.getString("place_name"),
                        rs.getDouble("latitude"),
                        rs.getDouble("longitude"),
                        rs.getBoolean("has_subscribed"),
                        rs.getBoolean("has_trusted"),
                        rs.getObject("face_account_id", UUID.class),
                        rs.getInt("total_count"),
                        rs.getInt("cell_count"),
                        rs.getDouble("cell_latitude"),
                        rs.getDouble("cell_longitude")),
                sql.args());

        List<PinRow> pinRows = new ArrayList<>();
        List<DiscoverCluster> clusters = new ArrayList<>();
        for (PinRow row : rows) {
            if (grid.isPin(row.totalCount(), row.cellCount())) pinRows.add(row);
            else clusters.add(new DiscoverCluster(row.cellLatitude(), row.cellLongitude(), row.cellCount()));
        }
        Map<UUID, Face> faces = tasters.faces(pinRows.stream()
                .map(PinRow::faceAccountId)
                .filter(Objects::nonNull)
                .distinct()
                .toList());
        List<DiscoverPin> pins = pinRows.stream()
                .map(row -> {
                    Face face = faces.get(row.faceAccountId());
                    return new DiscoverPin(
                            row.placeId().toString(),
                            row.name(),
                            row.latitude(),
                            row.longitude(),
                            row.subscribed() ? PinKind.SUBSCRIBED : PinKind.OTHER,
                            row.trusted(),
                            row.faceAccountId() == null
                                    ? null
                                    : row.faceAccountId().toString(),
                            face == null ? null : face.nickname(),
                            face == null ? null : face.avatar(),
                            face == null ? 1 : face.avatarVariant());
                })
                .toList();
        return new DiscoverPins(pins, clusters);
    }

    /**
     * 목록·핀이 함께 쓰는 거르기 SQL입니다(WITH부터 filtered CTE까지, 뒤에 쉼표 없음). filtered 칼럼: place_id·place_name·latitude·longitude·
     * record_count(고른 관계 안 다른 맛객 기록 수)·priority(추천 단계 0~3)·lead_record_id·lead_score·face_account_id(핀 얼굴)·
     * has_subscribed·has_trusted.
     */
    private Sql filtered(
            UUID viewerId, DiscoverRequest request, MapArea area, String[] words, UUID onlyPlace, String[] hiddenIds) {
        Set<UUID> subscribed = tasters.subscribedTasters(viewerId);
        Sql sql = new Sql().add("WITH ").add(TasterAffinity.prefix(viewerId, subscribed));
        sql.add(
                """
                cand AS (
                    SELECT p.place_id, p.place_name, p.latitude, p.longitude FROM restaurant_places p
                    WHERE p.closed_at IS NULL
                      AND NOT EXISTS (SELECT 1 FROM user_place_likes l WHERE l.account_id = ? AND l.place_id = p.place_id)
                      AND NOT EXISTS (SELECT 1 FROM user_place_dislikes d WHERE d.account_id = ? AND d.place_id = p.place_id)
                """,
                viewerId,
                viewerId);
        if (area != null) {
            sql.add(
                    "      AND p.latitude BETWEEN ? AND ? AND p.longitude BETWEEN ? AND ?\n",
                    area.south(),
                    area.north(),
                    area.west(),
                    area.east());
        }
        if (words.length > 0) {
            // 이름 · 분류 · 주소를 이은 글(idx_restaurant_places_search_trgm과 같은 식)에 낱말마다 들어 있어야 합니다. 낱말에는 공백이 없어
            // 세 칸 사이를 걸쳐 맞을 수 없으므로 "셋 중 한 곳에 있음"과 같습니다. 검색어의 %, _는 글자 그대로 찾습니다(LikePatterns).
            sql.add(
                    "      AND (p.place_name || ' ' || p.category || ' ' || p.address) ILIKE ALL (?::text[])\n",
                    (Object) words);
        }
        if (onlyPlace != null) sql.add("      AND p.place_id = ?\n", onlyPlace);
        sql.add("      AND NOT ")
                .add(avoidedPlaces.condition("p.place_id", viewerId, hiddenIds))
                .add("\n),\n");

        String scope =
                switch (request.scopeOrDefault()) {
                    case SUBSCRIBED -> " AND r.account_id IN (SELECT account_id FROM subs)";
                    case UNSUBSCRIBED -> " AND r.account_id NOT IN (SELECT account_id FROM subs)";
                    case ALL -> "";
                };
        sql.add(
                """
                recs AS (
                    SELECT r.record_id, r.place_id, r.account_id, r.reg_dt FROM restaurant_records r
                    JOIN cand c ON c.place_id = r.place_id
                    WHERE r.visibility = 'PUBLIC' AND r.account_id <> ? AND NOT (r.account_id = ANY(?::uuid[]))%s
                ),
                authors AS (SELECT DISTINCT account_id FROM recs),
                """
                        .formatted(scope),
                viewerId,
                hiddenIds);
        sql.add(TasterAffinity.affinity(settings, "authors"));
        sql.add(
                """
                ranked AS (
                    SELECT recs.*, a.trusted, a.trust_score, a.match_score, a.subscribed
                    FROM recs JOIN affinity a ON a.account_id = recs.account_id
                ),
                stats AS (
                    SELECT k.place_id, count(*) AS record_count,
                           CASE WHEN bool_or(k.trusted) THEN 0 WHEN bool_or(k.subscribed) THEN 1
                                WHEN bool_or(COALESCE(k.match_score, 0) > 0) THEN 2 ELSE 3 END AS priority,
                           (array_agg(k.record_id ORDER BY %1$s))[1] AS lead_record_id,
                           (array_agg(%2$s ORDER BY %1$s))[1] AS lead_score,
                           (array_agg(k.account_id ORDER BY %3$s))[1] AS face_account_id,
                           bool_or(k.subscribed) AS has_subscribed, bool_or(k.trusted) AS has_trusted
                    FROM ranked k GROUP BY k.place_id
                ),
                filtered AS (
                    SELECT c.place_id, c.place_name, c.latitude, c.longitude, s.record_count, s.priority, s.lead_record_id, s.lead_score,
                           s.face_account_id, s.has_subscribed, s.has_trusted
                    FROM cand c JOIN stats s ON s.place_id = c.place_id
                    WHERE true
                """
                        .formatted(
                                TasterAffinity.leadOrder("k"),
                                TasterAffinity.leadScore("k"),
                                TasterAffinity.faceOrder("k")));
        // 태그·매장 이용: 고른 관계의 기록들이 고른 것을 모두 가져야 맞습니다(기록 하나가 다 가질 필요는 없음, 그동안 화면
        // discoverModel.matchesFilters와 같음).
        String[] tagNames = request.tagNames();
        if (tagNames.length > 0) {
            sql.add(
                    """
                          AND (SELECT count(DISTINCT t.tag_name) FROM restaurant_record_tags t
                               JOIN recs r ON r.record_id = t.record_id
                               WHERE r.place_id = c.place_id AND t.tag_name = ANY(?::text[])) = ?
                    """,
                    tagNames,
                    tagNames.length);
        }
        String[] conditions = request.conditionNames();
        if (conditions.length > 0) {
            sql.add(
                    """
                          AND (SELECT count(DISTINCT v.condition_name) FROM restaurant_record_visit_conditions v
                               JOIN recs r ON r.record_id = v.record_id
                               WHERE r.place_id = c.place_id AND v.condition_name = ANY(?::text[])) = ?
                    """,
                    conditions,
                    conditions.length);
        }
        sql.add(")");
        return sql;
    }

    /**
     * 필터 화면 태그 순서에 쓰는 태그별 장소 수입니다. 그 지도 범위에서 발견에 보이는 곳(맛객 관계·태그 거르기 전)의 다른 맛객 기록을
     * 봅니다(그동안 화면 discoverModel.sortByUsage와 같음). 어느 태그 묶음을 보여 줄지는 화면이 정합니다.
     */
    private Map<String, Integer> tagCounts(UUID viewerId, MapArea area, String[] hiddenIds) {
        Sql avoided = avoidedPlaces.condition("p.place_id", viewerId, hiddenIds);
        Sql sql = new Sql()
                .add(
                        """
                        SELECT t.tag_name, count(DISTINCT r.place_id) AS place_count
                        FROM restaurant_places p
                        JOIN restaurant_records r ON r.place_id = p.place_id
                        JOIN restaurant_record_tags t ON t.record_id = r.record_id
                        WHERE p.closed_at IS NULL AND p.latitude BETWEEN ? AND ? AND p.longitude BETWEEN ? AND ?
                          AND r.visibility = 'PUBLIC' AND r.account_id <> ? AND NOT (r.account_id = ANY(?::uuid[]))
                          AND NOT EXISTS (SELECT 1 FROM user_place_likes l WHERE l.account_id = ? AND l.place_id = p.place_id)
                          AND NOT EXISTS (SELECT 1 FROM user_place_dislikes d WHERE d.account_id = ? AND d.place_id = p.place_id)
                          AND NOT """,
                        area.south(),
                        area.north(),
                        area.west(),
                        area.east(),
                        viewerId,
                        hiddenIds,
                        viewerId,
                        viewerId)
                .add(avoided)
                .add(" GROUP BY t.tag_name ORDER BY t.tag_name");
        Map<String, Integer> counts = new LinkedHashMap<>();
        jdbc.query(
                sql.text(),
                rs -> {
                    counts.put(rs.getString("tag_name"), rs.getInt("place_count"));
                },
                sql.args());
        return counts;
    }

    private record ListedRow(PlaceSummaryLoader.Row summary, double[] keys, int totalCount, MapArea bounds) {}

    private record PinRow(
            UUID placeId,
            String name,
            double latitude,
            double longitude,
            boolean subscribed,
            boolean trusted,
            UUID faceAccountId,
            int totalCount,
            int cellCount,
            double cellLatitude,
            double cellLongitude) {}

    /**
     * 이어 볼 위치: 앞 묶음 마지막 장소의 정렬 열쇠 네 칸과 장소 ID를 쉼표로 이어 주고받습니다. 정렬이 보는 사람(구독·신뢰)과 위치마다 달라
     * 시각 대신 열쇠를 씁니다(맛객 탭 TasterService.BrowseCursor와 같은 방식).
     */
    private record Cursor(double[] keys, UUID placeId) {
        static String encode(ListedRow row) {
            StringBuilder value = new StringBuilder();
            for (double key : row.keys()) value.append(key).append(',');
            return value.append(row.summary().placeId()).toString();
        }

        static Cursor parse(String value) {
            if (value == null || value.isBlank()) return null;
            String[] parts = value.split(",", -1);
            if (parts.length != 5) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
            try {
                double[] keys = new double[4];
                for (int index = 0; index < 4; index++) keys[index] = Double.parseDouble(parts[index]);
                return new Cursor(keys, UUID.fromString(parts[4]));
            } catch (IllegalArgumentException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
            }
        }
    }
}
