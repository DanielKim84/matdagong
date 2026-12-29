package kr.matdagong.place.mine;

import static kr.matdagong.place.mine.MyPlaceModels.*;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.common.time.DayCount;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.MapPinGrid;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import kr.matdagong.place.catalog.PlaceModels.DiscoverCluster;
import kr.matdagong.place.catalog.PlaceModels.MapArea;
import kr.matdagong.place.catalog.PlaceModels.PlaceSummaryView;
import kr.matdagong.place.catalog.PlaceModels.RecordVisibility;
import kr.matdagong.place.catalog.PlaceSummaryLoader;
import kr.matdagong.place.draft.QuickDraftModels.QuickPlaceDraftView;
import kr.matdagong.place.draft.QuickDraftService;
import kr.matdagong.place.location.GeoDistance;
import kr.matdagong.place.media.PlaceMediaUrls;
import kr.matdagong.place.recent.RecentPlaceService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 내 장소(가볼 곳 · 다녀온 곳 · 내 기록 · 별로였던 곳 · 최근 본 곳)를 서버가 조건대로 거르고 줄 세워 20곳씩 나눠 보냅니다(2026-12-22 점검
 * 7번). 그동안은 화면이 앱을 열 때와 활동마다 내 기록·하트·다녀온 곳·별로였던 곳·최근 본 곳·표시한 장소를 모두 받아(app/useMyPlaces)
 * 나 탭·내 맛집 모음·내 지도·기록 달력이 화면에서 나누고 셌습니다. 이제 화면은 표시용 장소 ID 묶음({@link #marks})만 들고, 목록·수·지도
 * 핀은 화면마다 여기서 받습니다.
 *
 * <p>세 갈래(MyPlaceCategory)는 SQL {@link #myCategories} 한 곳에서 나눕니다(그동안 화면 myMapModel.myMapPlaces가 하던 규칙): 내 기록이
 * 있으면 내 기록, 다녀왔고 별로였던 곳이 아니면 다녀온 곳, 하트했고 다녀오지 않았으면 가볼 곳입니다. 하트와 별로였던 곳은 서버가 늘
 * 하나만 남기므로(PlaceLikeService) 겹치지 않습니다.
 */
@Service
public class MyPlaceService {
    static final int PAGE_SIZE = ListSlice.APP_PAGE_SIZE;

    /** 기록 달력 한 번에 물을 수 있는 기간입니다. 달력 한 달(31일)과 그 앞뒤 주를 함께 물어도 들어갑니다(나 탭 이번 주). */
    static final Duration MAX_RECORD_DAYS_RANGE = Duration.ofDays(45);

    /**
     * 가게 분류의 첫 단계(분류 칩 "한식"·"카페")입니다. 화면 utils/format mainCategory와 같은 규칙입니다: 카카오 분류 글자
     * "음식점 > 카페 > 커피전문점"을 ">"로 나눠 비었거나 "음식점"인 칸을 빼고 첫 칸, 없으면 "맛집"입니다. 한쪽을 바꾸면 함께 바꿉니다.
     */
    static final String CUISINE_SQL =
            """
            COALESCE((SELECT btrim(part) FROM unnest(string_to_array(p.category, '>')) WITH ORDINALITY AS split(part, n)
                      WHERE btrim(part) NOT IN ('', '음식점') ORDER BY n LIMIT 1), '맛집')""";

    private static final String NOT_FOUND = "목록을 확인해 주세요.";

    private final JdbcTemplate jdbc;
    private final PlaceSummaryLoader summaries;
    private final QuickDraftService drafts;

    public MyPlaceService(@PlaceDatabase JdbcTemplate jdbc, PlaceSummaryLoader summaries, QuickDraftService drafts) {
        this.jdbc = jdbc;
        this.summaries = summaries;
        this.drafts = drafts;
    }

    /**
     * 표시용 장소 ID 묶음입니다(하트 · 다녀온 곳 · 별로였던 곳 · 내 기록이 있는 곳). 화면은 로그인할 때 한 번 받고 활동마다 그 ID만 고칩니다
     * (app/useMyPlaces). 가게 내용은 담지 않아 가볍습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public MyMarks marks(UUID accountId) {
        return new MyMarks(
                ids("SELECT place_id FROM user_place_likes WHERE account_id = ?", accountId),
                ids("SELECT place_id FROM user_place_visits WHERE account_id = ?", accountId),
                ids("SELECT place_id FROM user_place_dislikes WHERE account_id = ?", accountId),
                ids("SELECT place_id FROM restaurant_records WHERE account_id = ?", accountId));
    }

    /** 나 탭 숫자 칸·바로 가기 줄과 내 지도 세 칸의 수입니다. 같은 종류 목록의 allCount와 같은 기준입니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public MyPlaceCounts counts(UUID accountId) {
        Sql sql = new Sql()
                .add("WITH ")
                .add(myCategories(accountId))
                .add(
                        """
                        SELECT count(*) FILTER (WHERE category = 'WISH') AS wish,
                               count(*) FILTER (WHERE category = 'VISITED') AS to_record,
                               count(*) FILTER (WHERE category = 'RECORD') AS record,
                               (SELECT count(*) FROM user_place_dislikes WHERE account_id = ?) AS disliked,
                               (SELECT count(*) FROM (""",
                        accountId)
                .add(recentRows(accountId))
                .add(") recent) AS recent FROM my_cat");
        return jdbc.queryForObject(
                sql.text(),
                (rs, row) -> new MyPlaceCounts(
                        rs.getInt("wish"),
                        rs.getInt("to_record"),
                        rs.getInt("record"),
                        rs.getInt("disliked"),
                        rs.getInt("recent")),
                sql.args());
    }

    /**
     * 내 장소 목록 한 묶음입니다. 최근 것부터(at 내림차순, 같으면 장소 ID), 전체(ALL)는 내 기록 → 다녀온 곳 → 가볼 곳 순으로 갈래마다
     * 최근 것부터입니다. 첫 묶음(cursor 없음)에만 수·칩(allCount·dayCounts·cuisines·publicCount·privateCount)을 담고, 다음 묶음은 items와
     * nextCursor만 씁니다(화면 hooks/useCursorList가 첫 묶음 값을 씀).
     *
     * <p>placeId가 있으면 그 장소 한 곳만 같은 조건으로 보고 수도 함께 보냅니다. 화면이 하트·기록·공개 범위를 바꾼 뒤 목록 전체를 다시 받지
     * 않고 그 줄과 수만 고칠 때(app/myPlaceChanges), 내 지도에서 고른 핀의 카드를 열 때 씁니다. 조건에 맞지 않으면 items가 비어 화면이
     * 그 줄을 뺍니다. area가 있으면 그 지도 범위 안의 장소만 봅니다(내 지도 아래 목록 판).
     *
     * <p>near(내 위치)가 있으면 갈래·시각 대신 그 위치에서 가까운 곳부터 줄 세웁니다(내 지도 목록 판의 "가까운 순", 발견 목록의 가까운
     * 순과 같은 거리 계산 GeoDistance). 수·칩은 순서와 상관없어 같습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public MyPlacePage list(UUID accountId, MyPlaceQuery query) {
        UUID onlyPlace = PlaceIdentifiers.uuidOrNull(query.placeId());
        if (query.placeId() != null && onlyPlace == null)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, NOT_FOUND);
        if (query.near() != null && onlyPlace == null) return nearest(accountId, query);
        boolean ranked = query.kind() == MyPlaceList.ALL;
        Position position = Position.parse(query.cursor(), ranked);

        Sql page = keyed(accountId, query.kind())
                .add(" SELECT place_id, marked_at, category, rank FROM keyed WHERE true")
                .add(filters(query, true, true));
        if (onlyPlace != null) page.add(" AND place_id = ?", onlyPlace);
        if (position != null) {
            page.add(
                    " AND (rank > ? OR (rank = ? AND (marked_at, place_id) < (?, ?)))",
                    position.rank(),
                    position.rank(),
                    position.cursor().atUtc(),
                    position.cursor().id());
        }
        page.add(" ORDER BY rank, marked_at DESC, place_id DESC LIMIT ?", PAGE_SIZE + 1);
        List<Row> rows = jdbc.query(
                page.text(),
                (rs, index) -> new Row(
                        rs.getObject("place_id", UUID.class),
                        JdbcTimes.instant(rs, "marked_at"),
                        categoryOf(rs.getString("category")),
                        rs.getInt("rank"),
                        0),
                page.args());
        ListSlice<Row> slice = ListSlice.of(rows, PAGE_SIZE, last -> Position.encode(last, ranked));
        List<MyPlaceView> items = views(accountId, slice.items());
        if (position != null) return new MyPlacePage(items, slice.nextCursor(), 0, 0, List.of(), List.of(), 0, 0);
        return withMeta(accountId, query, items, slice.nextCursor());
    }

    /** list의 가까운 순 묶음입니다: 같은 조건의 줄을 near에서 가까운 곳부터(같으면 장소 ID) 놓고, 이어 볼 위치는 "거리,장소 ID"입니다. */
    private MyPlacePage nearest(UUID accountId, MyPlaceQuery query) {
        NearPosition position = NearPosition.parse(query.cursor());
        Sql page = keyed(accountId, query.kind())
                .add(
                        ",\nnear AS (SELECT place_id, marked_at, category, rank, "
                                + GeoDistance.sql("?::float8", "?::float8", "latitude", "longitude")
                                + " AS distance FROM keyed WHERE true",
                        query.near().latitude(),
                        query.near().latitude(),
                        query.near().longitude())
                .add(filters(query, true, true))
                .add(") SELECT * FROM near");
        if (position != null) {
            page.add(
                    " WHERE (distance, place_id) > (?, ?::uuid)",
                    position.distance(),
                    position.placeId().toString());
        }
        page.add(" ORDER BY distance, place_id LIMIT ?", PAGE_SIZE + 1);
        List<Row> rows = jdbc.query(
                page.text(),
                (rs, index) -> new Row(
                        rs.getObject("place_id", UUID.class),
                        JdbcTimes.instant(rs, "marked_at"),
                        categoryOf(rs.getString("category")),
                        rs.getInt("rank"),
                        rs.getDouble("distance")),
                page.args());
        ListSlice<Row> slice = ListSlice.of(rows, PAGE_SIZE, NearPosition::encode);
        List<MyPlaceView> items = views(accountId, slice.items());
        if (position != null) return new MyPlacePage(items, slice.nextCursor(), 0, 0, List.of(), List.of(), 0, 0);
        return withMeta(accountId, query, items, slice.nextCursor());
    }

    /**
     * 내 지도 핀입니다. 고른 갈래의 장소 가운데 지도 범위 안을 배율에 맞춰 묶어 보내고(발견 지도와 같은 MapPinGrid), 마커가 2/3 이상
     * 보이는 범위 안 수와 고른 갈래 모든 장소를 감싸는 범위를 함께 보냅니다. 지도 범위가 없으면 핀 없이 수와 범위만 보냅니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public MyPins pins(UUID accountId, MyPinsRequest request) {
        MapArea visible = request.visibleArea();
        Sql summary = scoped(accountId, request.scopeOrDefault())
                .add(
                        """
                         SELECT count(*) FILTER (WHERE latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?) AS visible_count,
                                count(*) AS total_count,
                                min(latitude) AS min_latitude, max(latitude) AS max_latitude,
                                min(longitude) AS min_longitude, max(longitude) AS max_longitude
                         FROM scoped""",
                        visible == null ? 0 : visible.south(),
                        visible == null ? -1 : visible.north(),
                        visible == null ? 0 : visible.west(),
                        visible == null ? -1 : visible.east());
        Object[] totals = jdbc.queryForObject(
                summary.text(),
                (rs, row) -> new Object[] {
                    rs.getInt("visible_count"),
                    rs.getInt("total_count") == 0
                            ? null
                            : new MapArea(
                                    rs.getDouble("min_latitude"),
                                    rs.getDouble("min_longitude"),
                                    rs.getDouble("max_latitude"),
                                    rs.getDouble("max_longitude"))
                },
                summary.args());
        int visibleCount = (int) totals[0];
        MapArea bounds = (MapArea) totals[1];

        MapArea area = request.area();
        if (area == null || bounds == null) return new MyPins(List.of(), List.of(), visibleCount, bounds);
        MapPinGrid grid = MapPinGrid.of(request.zoomLevel());
        Sql sql = scoped(accountId, request.scopeOrDefault())
                .add(
                        """
                        , filtered AS (
                            SELECT * FROM scoped WHERE latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?
                        )""",
                        area.south(),
                        area.north(),
                        area.west(),
                        area.east());
        grid.appendTo(sql, "filtered");
        List<MyPin> pins = new ArrayList<>();
        List<DiscoverCluster> clusters = new ArrayList<>();
        jdbc.query(
                sql.text(),
                (RowCallbackHandler) rs -> {
                    if (grid.isPin(rs.getInt("total_count"), rs.getInt("cell_count"))) {
                        pins.add(new MyPin(
                                rs.getObject("place_id", UUID.class).toString(),
                                rs.getString("place_name"),
                                rs.getDouble("latitude"),
                                rs.getDouble("longitude"),
                                categoryOf(rs.getString("category")),
                                RecordVisibility.PRIVATE.name().equals(rs.getString("visibility"))));
                    } else {
                        clusters.add(new DiscoverCluster(
                                rs.getDouble("cell_latitude"),
                                rs.getDouble("cell_longitude"),
                                rs.getInt("cell_count")));
                    }
                },
                sql.args());
        return new MyPins(pins, clusters, visibleCount, bounds);
    }

    /**
     * 기록 달력·나 탭 이번 주의 날마다 내 기록 수와 그날 대표 사진입니다(요청한 시간대의 날짜, 오래된 날부터). 대표 사진은 그날 가장 나중에
     * 남긴 기록의 첫 사진이고 달력 칸에 넣습니다(2026-12-28: 보드 적용 때 빠진 달력 칸 사진을 되살림). 그날 기록 목록은 list(kind=RECORD, from·to)로
     * 받습니다. 한 번에 {@link #MAX_RECORD_DAYS_RANGE}까지만 묻습니다(400).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<RecordDay> recordDays(UUID accountId, Instant from, Instant to, ZoneId zone) {
        if (from == null
                || to == null
                || !from.isBefore(to)
                || Duration.between(from, to).compareTo(MAX_RECORD_DAYS_RANGE) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "기간을 확인해 주세요.");
        }
        return jdbc.query(
                """
                SELECT d.day, count(*) AS total,
                       (array_agg(d.photo_id ORDER BY d.reg_dt DESC) FILTER (WHERE d.photo_id IS NOT NULL))[1] AS photo_id
                FROM (
                    SELECT (r.reg_dt AT TIME ZONE ?)::date AS day, r.reg_dt,
                           (SELECT ph.photo_id FROM restaurant_record_photos ph
                            WHERE ph.record_id = r.record_id ORDER BY ph.sort_no LIMIT 1) AS photo_id
                    FROM restaurant_records r
                    WHERE r.account_id = ? AND r.reg_dt >= ? AND r.reg_dt < ?
                ) d
                GROUP BY d.day ORDER BY d.day
                """,
                (rs, row) -> {
                    UUID photoId = rs.getObject("photo_id", UUID.class);
                    return new RecordDay(
                            rs.getObject("day", LocalDate.class),
                            rs.getInt("total"),
                            photoId == null ? null : PlaceMediaUrls.recordPhoto(photoId));
                },
                zone.getId(),
                accountId,
                from.atOffset(ZoneOffset.UTC),
                to.atOffset(ZoneOffset.UTC));
    }

    /**
     * 지도 제공자 가게 ID로 맛다공 장소를 찾습니다. 카카오 가게 목록(기록하기·빠른 저장의 가게 고르기, 내 지도·발견의 가게 검색)이 내
     * 갈래 이름표와 맛다공 기록 수를 붙이고, 고르면 맛다공 상세로 잇는 데 씁니다. 맛다공에 없는 가게는 빠집니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ProviderMatch> lookup(UUID accountId, ProviderLookupRequest request) {
        String provider = PlaceIdentifiers.providerCode(request.providerCode());
        Map<UUID, String> providerIds = new LinkedHashMap<>();
        jdbc.query(
                "SELECT place_id, provider_place_id FROM restaurant_places WHERE provider_code = ? AND provider_place_id = ANY(?::text[])",
                (RowCallbackHandler)
                        rs -> providerIds.put(rs.getObject("place_id", UUID.class), rs.getString("provider_place_id")),
                provider,
                request.providerPlaceIds().toArray(String[]::new));
        if (providerIds.isEmpty()) return List.of();
        Map<UUID, MyPlaceCategory> categories = new HashMap<>();
        Sql sql = new Sql()
                .add("WITH ")
                .add(myCategories(accountId))
                .add(" SELECT place_id, category FROM my_cat WHERE place_id = ANY(?::uuid[])", (Object)
                        JdbcArrays.uuidParam(providerIds.keySet()));
        jdbc.query(
                sql.text(),
                (RowCallbackHandler) rs ->
                        categories.put(rs.getObject("place_id", UUID.class), categoryOf(rs.getString("category"))),
                sql.args());
        return summaries.loadLed(List.copyOf(providerIds.keySet()), accountId, true).stream()
                .map(place -> {
                    UUID placeId = UUID.fromString(place.id());
                    return new ProviderMatch(providerIds.get(placeId), categories.get(placeId), place);
                })
                .toList();
    }

    /**
     * 내 장소마다 갈래·줄 세울 시각을 고르는 CTE(my_cat, 뒤에 쉼표 없음)입니다. 칼럼: place_id · category(RECORD·VISITED·WISH) ·
     * marked_at · visibility(내 기록만) · has_draft(다녀온 곳 가운데 빠른 저장이 있는 곳). 다녀온 곳의 시각은 빠른 저장한 때(다시 저장하면 그때), 없으면 다녀온 곳이 된 때입니다(그동안
     * 기록할 곳 화면이 쓰던 시각).
     */
    private static Sql myCategories(UUID accountId) {
        return new Sql()
                .add(
                        """
                        my_cat AS (
                            SELECT r.place_id, 'RECORD' AS category, r.reg_dt AS marked_at, r.visibility, false AS has_draft
                            FROM restaurant_records r WHERE r.account_id = ?
                            UNION ALL
                            SELECT v.place_id, 'VISITED', COALESCE(d.reg_dt, v.reg_dt), NULL, d.reg_dt IS NOT NULL
                            FROM user_place_visits v
                            JOIN restaurant_places vp ON vp.place_id = v.place_id
                            LEFT JOIN place_quick_drafts d ON d.account_id = v.account_id
                                 AND d.provider_code = vp.provider_code AND d.provider_place_id = vp.provider_place_id
                            WHERE v.account_id = ?
                              AND NOT EXISTS (SELECT 1 FROM restaurant_records r WHERE r.account_id = v.account_id AND r.place_id = v.place_id)
                              AND NOT EXISTS (SELECT 1 FROM user_place_dislikes x WHERE x.account_id = v.account_id AND x.place_id = v.place_id)
                            UNION ALL
                            SELECT l.place_id, 'WISH', l.reg_dt, NULL, false
                            FROM user_place_likes l
                            WHERE l.account_id = ?
                              AND NOT EXISTS (SELECT 1 FROM user_place_visits v WHERE v.account_id = l.account_id AND v.place_id = l.place_id)
                              AND NOT EXISTS (SELECT 1 FROM restaurant_records r WHERE r.account_id = l.account_id AND r.place_id = l.place_id)
                        )""",
                        accountId,
                        accountId,
                        accountId);
    }

    /** 최근 본 곳(기간 안, 최대 수까지) 줄입니다: place_id · viewed_at. RecentPlaceService가 남기는 기준과 같습니다. */
    private static Sql recentRows(UUID accountId) {
        return new Sql()
                .add(
                        """
                        SELECT place_id, viewed_at FROM user_recent_places
                        WHERE account_id = ? AND viewed_at >= now() - make_interval(days => ?)
                        ORDER BY viewed_at DESC LIMIT ?""",
                        accountId,
                        RecentPlaceService.RETENTION_DAYS,
                        RecentPlaceService.MAX_RECENT_PLACES);
    }

    /**
     * 목록 종류의 줄을 모은 keyed CTE까지(WITH부터, 뒤에 쉼표 없음)입니다. 칼럼: place_id · marked_at · category(내 갈래, 없으면 null) ·
     * visibility · cuisine(분류 첫 단계) · rank(전체 목록의 갈래 순서, 나머지는 0) · latitude · longitude(지도 범위 조건).
     */
    private static Sql keyed(UUID accountId, MyPlaceList kind) {
        Sql sql = new Sql().add("WITH ").add(myCategories(accountId)).add(",\nbase AS (\n");
        switch (kind) {
            case WISH, RECORD, TO_RECORD -> sql.add(
                    "SELECT c.place_id, c.marked_at, c.category, c.visibility FROM my_cat c WHERE c.category = ?",
                    switch (kind) {
                        case WISH -> MyPlaceCategory.WISH.name();
                        case RECORD -> MyPlaceCategory.RECORD.name();
                        default -> MyPlaceCategory.VISITED.name();
                    });
            case DRAFTS -> sql.add("SELECT c.place_id, c.marked_at, c.category, c.visibility FROM my_cat c"
                    + " WHERE c.category = 'VISITED' AND c.has_draft");
            case ALL -> sql.add("SELECT c.place_id, c.marked_at, c.category, c.visibility FROM my_cat c");
            case DISLIKED -> sql.add(
                    """
                        SELECT d.place_id, d.reg_dt AS marked_at, c.category, c.visibility
                        FROM user_place_dislikes d LEFT JOIN my_cat c ON c.place_id = d.place_id
                        WHERE d.account_id = ?""",
                    accountId);
            case RECENT -> sql.add("SELECT u.place_id, u.viewed_at AS marked_at, c.category, c.visibility FROM (")
                    .add(recentRows(accountId))
                    .add(") u LEFT JOIN my_cat c ON c.place_id = u.place_id");
        }
        String rank =
                kind == MyPlaceList.ALL ? "CASE b.category WHEN 'RECORD' THEN 0 WHEN 'VISITED' THEN 1 ELSE 2 END" : "0";
        return sql.add(
                """

                ),
                keyed AS (
                    SELECT b.*, %s AS cuisine, %s AS rank, p.latitude, p.longitude
                    FROM base b JOIN restaurant_places p ON p.place_id = b.place_id
                )"""
                        .formatted(CUISINE_SQL, rank));
    }

    /** 고른 갈래의 장소에 이름·위치를 붙인 scoped CTE까지(WITH부터)입니다(내 지도 핀). */
    private static Sql scoped(UUID accountId, MyMapScope scope) {
        Sql sql = new Sql()
                .add("WITH ")
                .add(myCategories(accountId))
                .add(
                        """
                        ,
                        scoped AS (
                            SELECT c.place_id, c.category, c.visibility, p.place_name, p.latitude, p.longitude
                            FROM my_cat c JOIN restaurant_places p ON p.place_id = c.place_id""");
        if (scope != MyMapScope.ALL) {
            // 범위 칩 이름(WISH·VISITED·RECORD)은 갈래 이름과 같습니다.
            sql.add(" WHERE c.category = ?", scope.name());
        }
        return sql.add("\n)");
    }

    /** 칩·기간·지도 범위 조건입니다. 칩 수(cuisines·publicCount)는 그 칩 조건을 빼고 셉니다. */
    private static Sql filters(MyPlaceQuery query, boolean withCuisine, boolean withVisibility) {
        Sql sql = new Sql();
        if (withCuisine && query.cuisine() != null && !query.cuisine().isBlank())
            sql.add(" AND cuisine = ?", query.cuisine());
        if (withVisibility && query.visibility() != null)
            sql.add(" AND visibility = ?", query.visibility().name());
        if (query.from() != null) sql.add(" AND marked_at >= ?", query.from().atOffset(ZoneOffset.UTC));
        if (query.to() != null) sql.add(" AND marked_at < ?", query.to().atOffset(ZoneOffset.UTC));
        MapArea area = query.area();
        if (area != null)
            sql.add(
                    " AND latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?",
                    area.south(),
                    area.north(),
                    area.west(),
                    area.east());
        return sql;
    }

    /** 첫 묶음(또는 한 곳 요청)에 수·칩을 붙입니다. */
    private MyPlacePage withMeta(UUID accountId, MyPlaceQuery query, List<MyPlaceView> items, String nextCursor) {
        Sql counts = keyed(accountId, query.kind())
                .add(" SELECT count(*) AS all_count, count(*) FILTER (WHERE true")
                .add(filters(query, true, true))
                .add(") AS total_count, count(*) FILTER (WHERE visibility = 'PUBLIC') AS public_count,"
                        + " count(*) FILTER (WHERE visibility = 'PRIVATE') AS private_count FROM keyed");
        int[] totals = jdbc.queryForObject(
                counts.text(),
                (rs, row) -> new int[] {
                    rs.getInt("all_count"),
                    rs.getInt("total_count"),
                    rs.getInt("public_count"),
                    rs.getInt("private_count")
                },
                counts.args());

        String zone = query.zone().getId();
        Sql days = keyed(accountId, query.kind())
                .add(" SELECT (marked_at AT TIME ZONE ?)::date AS day, count(*) AS total FROM keyed WHERE true", zone)
                .add(filters(query, true, true))
                .add(
                        " AND marked_at >= (date_trunc('day', now() AT TIME ZONE ?) - make_interval(days => ?)) AT TIME ZONE ?"
                                + " GROUP BY day ORDER BY day DESC",
                        zone,
                        AppRules.LIST_DAY_BAND_PAST_DAYS,
                        zone);
        List<DayCount> dayCounts = jdbc.query(
                days.text(),
                (rs, row) -> new DayCount(rs.getObject("day", LocalDate.class), rs.getInt("total")),
                days.args());

        List<String> cuisines = List.of();
        if (query.kind() == MyPlaceList.WISH) {
            // 칩 순서는 그 분류에서 가장 최근에 하트한 순입니다(그동안 화면이 하트 목록 순서대로 처음 나온 분류부터 늘어놓던 것과 같음).
            Sql cuisineSql = keyed(accountId, query.kind())
                    .add(" SELECT cuisine FROM keyed WHERE true")
                    .add(filters(query, false, true))
                    .add(" GROUP BY cuisine ORDER BY max(marked_at) DESC, cuisine");
            cuisines = jdbc.queryForList(cuisineSql.text(), String.class, cuisineSql.args());
        }
        boolean records = query.kind() == MyPlaceList.RECORD;
        return new MyPlacePage(
                items,
                nextCursor,
                totals[1],
                totals[0],
                dayCounts,
                cuisines,
                records ? totals[2] : 0,
                records ? totals[3] : 0);
    }

    /** 줄마다 목록 줄 장소(대표 기록·내 기록)와 다녀온 곳의 빠른 저장을 붙입니다. */
    private List<MyPlaceView> views(UUID accountId, List<Row> rows) {
        if (rows.isEmpty()) return List.of();
        List<UUID> placeIds = rows.stream().map(Row::placeId).toList();
        Map<String, PlaceSummaryView> places = new HashMap<>();
        summaries.loadLed(placeIds, accountId, true).forEach(place -> places.put(place.id(), place));
        List<UUID> visited = rows.stream()
                .filter(row -> row.category() == MyPlaceCategory.VISITED)
                .map(Row::placeId)
                .toList();
        Map<String, QuickPlaceDraftView> draftByPlace = drafts.draftsOf(accountId, visited);
        return rows.stream()
                .map(row -> {
                    PlaceSummaryView place = places.get(row.placeId().toString());
                    if (place == null) return null;
                    return new MyPlaceView(row.at().toString(), row.category(), place, draftByPlace.get(place.id()));
                })
                .filter(Objects::nonNull)
                .toList();
    }

    private List<String> ids(String sql, UUID accountId) {
        return jdbc.queryForList(sql, UUID.class, accountId).stream()
                .map(UUID::toString)
                .toList();
    }

    private static MyPlaceCategory categoryOf(String value) {
        return value == null ? null : MyPlaceCategory.valueOf(value);
    }

    /**
     * 내 장소 목록 요청입니다.
     *
     * @param cuisine 가볼 곳 분류 칩(가게 분류 첫 단계, {@link #CUISINE_SQL})
     * @param visibility 내 기록 공개 범위 칩
     * @param from 이 시각부터(기록 달력의 그 달·그날)
     * @param to 이 시각 전까지
     * @param placeId 그 장소 한 곳만(목록 한 줄 고치기·내 지도 카드)
     * @param area 이 지도 범위 안만(내 지도 아래 목록 판: 핀의 visibleArea와 같은 범위라 pins의 visibleCount와 같은 곳들). 없으면 전체
     * @param near 내 위치. 있으면 가까운 곳부터 줄 세움(내 지도 목록 판의 "가까운 순"), 없으면 최근 것부터
     * @param zone dayCounts를 나눌 기기 시간대
     */
    public record MyPlaceQuery(
            MyPlaceList kind,
            String cuisine,
            RecordVisibility visibility,
            Instant from,
            Instant to,
            String placeId,
            MapArea area,
            Near near,
            String cursor,
            ZoneId zone) {}

    /** 가까운 순의 기준 위치입니다. 위도·경도가 모두 있어야 만들어집니다. */
    public record Near(double latitude, double longitude) {
        public static Near of(Double latitude, Double longitude) {
            return latitude == null || longitude == null ? null : new Near(latitude, longitude);
        }
    }

    /** 목록 한 줄입니다. distance는 가까운 순일 때만 near에서의 거리(m)이고, 나머지는 0입니다. */
    private record Row(UUID placeId, Instant at, MyPlaceCategory category, int rank, double distance) {}

    /** 가까운 순의 이어 볼 위치: 앞 묶음 마지막 줄의 "거리,장소 ID"입니다(발견 PlaceDiscoverService.Cursor와 같은 방식). */
    private record NearPosition(double distance, UUID placeId) {
        static String encode(Row row) {
            return row.distance() + "," + row.placeId();
        }

        static NearPosition parse(String value) {
            if (value == null || value.isBlank()) return null;
            int comma = value.indexOf(',');
            try {
                return new NearPosition(
                        Double.parseDouble(value.substring(0, comma)), UUID.fromString(value.substring(comma + 1)));
            } catch (RuntimeException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "목록 위치를 확인해 주세요.");
            }
        }
    }

    /**
     * 이어 볼 위치: 앞 묶음 마지막 줄의 (시각, 장소 ID)입니다(ListCursor). 전체 목록은 갈래 순서도 함께 봐야 해 "갈래 순서,시각|ID"로
     * 주고받습니다.
     */
    private record Position(int rank, ListCursor cursor) {
        static String encode(Row row, boolean ranked) {
            String cursor = new ListCursor(row.at(), row.placeId()).encode();
            return ranked ? row.rank() + "," + cursor : cursor;
        }

        static Position parse(String value, boolean ranked) {
            if (value == null || value.isBlank()) return null;
            if (!ranked) return new Position(0, ListCursor.parseOr(value, ListCursor.NEWEST));
            int comma = value.indexOf(',');
            try {
                return new Position(
                        Integer.parseInt(value.substring(0, comma)),
                        ListCursor.parseOr(value.substring(comma + 1), ListCursor.NEWEST));
            } catch (RuntimeException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "목록 위치를 확인해 주세요.");
            }
        }
    }
}
