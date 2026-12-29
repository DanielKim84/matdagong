package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.module.TasterDirectory.SubscribedTaster;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.profile.AvoidedPlaces;
import kr.matdagong.place.profile.HiddenTasters;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 화면마다 필요한 장소만 나눠 보내는 조회입니다(2026-12-14, 앱을 켤 때 모든 장소와 모든 공개 기록을 한 번에 받던 것을 나눔).
 * 피드는 기록을 최신순으로 한 묶음씩, 스토리 줄은 구독한 맛객을 20명씩, 맛객 프로필은 그 맛객의 공개 기록을 20곳씩 보냅니다(맛객 탭
 * 숫자는 profile/TasterRecordCounts, 발견 지도·검색은 PlaceDiscoverService, 내 장소는 mine/MyPlaceService). 모두 목록 줄 모양
 * (PlaceSummaryView, 2026-12-22 점검 4번)으로 카드가 그리는 기록 하나만 담고, 공개 기록만 담고 신고로 가려진 맛객의 기록은 뺍니다. 내가
 * 고른 피하고 싶은 조건을 맛객 대부분이 고른 장소도 묶음을 자르기 전에 SQL 안에서 뺍니다(AvoidedPlaces.condition, 화면에서 거르면 한
 * 묶음 수가 모자라 보임). 피드 구독 갈래와 스토리 줄의 구독 맛객은 화면이 보내지 않고 서버가 커뮤니티 모듈에 묻습니다
 * (TasterDirectory.subscriptions, 2026-12-22: 그동안 화면이 구독 ID를 최대 1000개 요청 본문에 담아 보냄).
 */
@Service
public class PlaceBrowseService {
    /**
     * 피드 한 묶음 수입니다. 사진이 크고 한 장이 화면을 많이 차지하는 카드라 다른 앱 목록(ListSlice.APP_PAGE_SIZE 20)보다 적게 보냅니다
     * (2026-12-14 사용자 결정 "큰 카드 목록은 더 적게", docs/coding-style.md 3장 "피드 카드는 10개"). 화면은 수를 정하지 않습니다.
     */
    static final int FEED_PAGE_SIZE = 10;
    /** 스토리 줄 한 묶음 맛객 수(앱 목록 공통 수). 화면은 가로 줄 끝에 닿거나 스토리 뷰어가 받은 맛객 끝에 닿으면 다음 묶음을 받습니다. */
    static final int STORY_PAGE_SIZE = ListSlice.APP_PAGE_SIZE;
    /** 스토리: 안 본 새 기록이 있을 때 한 맛객분 스토리에 담는 최대 기록 수(shared/app-rules.json story.limit). */
    static final int STORY_LIMIT = AppRules.STORY_LIMIT;
    /** 스토리: 안 본 새 기록이 없을 때 보여 줄 맛객별 최근 기록 수(shared/app-rules.json story.latestPerTaster). */
    static final int STORY_LATEST_PER_TASTER = AppRules.STORY_LATEST_PER_TASTER;
    /** 스토리: "안 본 새 기록"으로 치는 기간(일). 기간의 시작은 서버 시각으로 정합니다(shared/app-rules.json story.windowDays). */
    static final int STORY_WINDOW_DAYS = AppRules.STORY_WINDOW_DAYS;
    /**
     * 스토리: 맛객마다 최근 기록을 이만큼까지만 보고 그 안에서 안 본 새 기록을 셉니다(그동안 화면이 받던 맛객별 최근 기록 수와 같음). 한
     * 맛객이 기간 안에 이보다 많이 남겨도 넘겨 볼 기록(STORY_LIMIT)은 모자라지 않습니다.
     */
    static final int STORY_MAX_PER_TASTER = 30;
    /** 맛객 프로필 추천 맛집 한 묶음 수(앱 목록 공통 수). */
    static final int TASTER_PAGE_SIZE = ListSlice.APP_PAGE_SIZE;

    private static final String INVALID_CURSOR = "목록 위치를 확인해 주세요.";

    private final JdbcTemplate jdbc;
    private final PlaceSummaryLoader summaries;
    private final HiddenTasters hiddenTasters;
    private final AvoidedPlaces avoidedPlaces;
    private final TasterDirectory tasters;

    public PlaceBrowseService(
            @PlaceDatabase JdbcTemplate jdbc,
            PlaceSummaryLoader summaries,
            HiddenTasters hiddenTasters,
            AvoidedPlaces avoidedPlaces,
            TasterDirectory tasters) {
        this.jdbc = jdbc;
        this.summaries = summaries;
        this.hiddenTasters = hiddenTasters;
        this.avoidedPlaces = avoidedPlaces;
        this.tasters = tasters;
    }

    /**
     * 다른 맛객의 공개 기록을 최신순(남긴 시각, 같으면 기록 ID)으로 FEED_PAGE_SIZE개씩 보냅니다. scope가 SUBSCRIBED면 보는 사람이 지금
     * 이용 중인 구독의 맛객 기록만(끝난 회차·해지는 커뮤니티 SubscriptionQueries 기준으로 빠짐), cursor가 있으면 그 기록 다음부터
     * 보냅니다. 내 기록은 넣지 않습니다. 카드 하나가 기록 하나이고 lead가 그 기록입니다.
     *
     * @param cursor 앞 묶음 응답의 nextCursor
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public ListSlice<PlaceSummaryView> feed(UUID viewerId, FeedScope scope, String cursor) {
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        RecordCursor after = RecordCursor.parse(cursor);
        String[] tasterIds = null;
        if (scope == FeedScope.SUBSCRIBED) {
            tasterIds = tasters.subscribedTasters(viewerId).stream()
                    .map(UUID::toString)
                    .toArray(String[]::new);
            if (tasterIds.length == 0) return new ListSlice<>(List.of(), null);
        }
        Sql sql = new Sql()
                .add(
                        """
                        SELECT r.record_id, r.place_id, r.account_id, r.reg_dt FROM restaurant_records r
                        WHERE r.visibility = 'PUBLIC' AND r.account_id <> ?
                          AND NOT (r.account_id = ANY(?::uuid[]))
                          AND (?::uuid[] IS NULL OR r.account_id = ANY(?::uuid[]))
                          AND (?::timestamptz IS NULL OR (r.reg_dt, r.record_id) < (?::timestamptz, ?::uuid))
                          AND NOT """,
                        viewerId,
                        hiddenIds,
                        tasterIds,
                        tasterIds,
                        after == null ? null : Timestamp.from(after.recordedAt()),
                        after == null ? null : Timestamp.from(after.recordedAt()),
                        after == null ? null : after.recordId())
                .add(avoidedPlaces.condition("r.place_id", viewerId, hiddenIds))
                .add(" ORDER BY r.reg_dt DESC, r.record_id DESC LIMIT ?", FEED_PAGE_SIZE + 1);
        List<RecordRow> rows = jdbc.query(sql.text(), RECORD_ROW, sql.args());
        ListSlice<RecordRow> slice = ListSlice.of(rows, FEED_PAGE_SIZE, RecordCursor::of);
        return new ListSlice<>(cards(slice.items(), viewerId, hiddenIds), slice.nextCursor());
    }

    /**
     * 피드 스토리 줄을 맛객 STORY_PAGE_SIZE명씩 보냅니다(2026-12-22: 그동안 화면이 구독 ID를 모두 보내 모든 맛객의 재료를 받고 화면에서
     * 묶고 줄 세움). 그 화면 규칙을 그대로 옮겼습니다.
     *
     * <ul>
     *   <li>맛객: 보는 사람이 지금 이용 중인 구독의 맛객 모두(기록이 없어도 넣음, 신고로 가려진 맛객은 뺌).
     *   <li>안 본 새 기록: 그 맛객의 최근 공개 기록 STORY_MAX_PER_TASTER개 중 서버 시각으로 STORY_WINDOW_DAYS일 안에 남겼고 아직 보지
     *       않은(story_seen_records에 없는) 기록. 피하고 싶은 장소는 빼고 셉니다.
     *   <li>넘겨 볼 기록(records): 안 본 새 기록이 있으면 그것만 오래된 것부터 STORY_LIMIT개, 없으면 가장 최근 기록
     *       STORY_LATEST_PER_TASTER개를 최신부터.
     *   <li>순서: 안 본 새 기록이 있는 맛객 먼저 → 넘겨 볼 기록 중 가장 최근 기록이 최근인 맛객 → 넘겨 볼 기록이 많은 맛객 → 최근에 구독한
     *       맛객(커뮤니티 구독 ID 묶음 순서) → 맛객 ID.
     * </ul>
     *
     * 본 기록이 바뀌면 순서도 바뀌므로, 화면은 스토리를 닫은 뒤 첫 묶음부터 다시 받고 이어 받은 묶음에 이미 받은 맛객이 다시 오면 한 번만 둡니다.
     *
     * @param cursor 앞 묶음 응답의 nextCursor(StoryCursor). 형식이 틀리면 400입니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public ListSlice<StoryGroupView> stories(UUID viewerId, String cursor) {
        StoryCursor after = StoryCursor.parse(cursor);
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        Set<String> hidden = new HashSet<>(Arrays.asList(hiddenIds));
        List<SubscribedTaster> subscribed = tasters.subscriptions(viewerId).stream()
                .filter(taster -> !hidden.contains(taster.tasterId().toString()))
                .toList();
        if (subscribed.isEmpty()) return new ListSlice<>(List.of(), null);
        Sql sql = new Sql()
                .add(
                        """
                        WITH subscribed AS (
                            SELECT account_id, subscribed_at
                            FROM unnest(?::uuid[], ?::timestamptz[]) AS s(account_id, subscribed_at)
                        ), recent AS (
                            SELECT s.account_id, latest.record_id, latest.place_id, latest.reg_dt,
                                   row_number() OVER (PARTITION BY s.account_id ORDER BY latest.reg_dt DESC, latest.record_id DESC) AS rank_no,
                                   latest.reg_dt >= ? AND NOT EXISTS (
                                       SELECT 1 FROM story_seen_records seen
                                       WHERE seen.account_id = ? AND seen.record_id = latest.record_id
                                   ) AS unseen
                            FROM subscribed s
                            CROSS JOIN LATERAL (
                                SELECT r.record_id, r.place_id, r.reg_dt FROM restaurant_records r
                                WHERE r.account_id = s.account_id AND r.visibility = 'PUBLIC' AND NOT """,
                        subscribed.stream()
                                .map(taster -> taster.tasterId().toString())
                                .toArray(String[]::new),
                        subscribed.stream()
                                .map(taster -> taster.subscribedAt().toString())
                                .toArray(String[]::new),
                        Timestamp.from(storySince()),
                        viewerId)
                .add(avoidedPlaces.condition("r.place_id", viewerId, hiddenIds))
                .add(
                        """

                                ORDER BY r.reg_dt DESC, r.record_id DESC
                                LIMIT ?
                            ) latest
                        ), counted AS (
                            SELECT recent.*,
                                   count(*) FILTER (WHERE unseen) OVER (PARTITION BY account_id) AS unseen_count,
                                   row_number() OVER (PARTITION BY account_id, unseen ORDER BY reg_dt, record_id) AS oldest_no
                            FROM recent
                        ), shown AS (
                            SELECT account_id, record_id, place_id, reg_dt, unseen_count FROM counted
                            WHERE CASE WHEN unseen_count > 0 THEN unseen AND oldest_no <= ? ELSE rank_no <= ? END
                        ), grouped AS (
                            SELECT s.account_id, s.subscribed_at,
                                   COALESCE(max(shown.unseen_count), 0)::int AS unseen_count,
                                   COALESCE(max(shown.reg_dt), to_timestamp(0)) AS latest_at,
                                   count(shown.record_id)::int AS shown_count
                            FROM subscribed s LEFT JOIN shown ON shown.account_id = s.account_id
                            GROUP BY s.account_id, s.subscribed_at
                        ), page AS (
                            SELECT grouped.*, (unseen_count > 0)::int AS fresh FROM grouped
                            WHERE ?::boolean OR ((unseen_count > 0)::int, latest_at, shown_count, subscribed_at, account_id)
                                < (?::int, ?::timestamptz, ?::int, ?::timestamptz, ?::uuid)
                            ORDER BY fresh DESC, latest_at DESC, shown_count DESC, subscribed_at DESC, account_id DESC
                            LIMIT ?
                        )
                        SELECT page.account_id, page.fresh, page.unseen_count, page.latest_at, page.shown_count,
                               page.subscribed_at, shown.record_id, shown.place_id
                        FROM page LEFT JOIN shown ON shown.account_id = page.account_id
                        ORDER BY page.fresh DESC, page.latest_at DESC, page.shown_count DESC, page.subscribed_at DESC,
                                 page.account_id DESC, shown.reg_dt DESC, shown.record_id DESC
                        """,
                        STORY_MAX_PER_TASTER,
                        STORY_LIMIT,
                        STORY_LATEST_PER_TASTER,
                        after == null,
                        after == null ? null : after.fresh(),
                        after == null ? null : Timestamp.from(after.latestAt()),
                        after == null ? null : after.shownCount(),
                        after == null ? null : Timestamp.from(after.subscribedAt()),
                        after == null ? null : after.tasterId(),
                        STORY_PAGE_SIZE + 1);
        Map<UUID, StoryGroupRow> groups = new LinkedHashMap<>();
        jdbc.query(
                sql.text(),
                rs -> {
                    StoryGroupRow group =
                            groups.computeIfAbsent(rs.getObject("account_id", UUID.class), id -> storyGroup(rs, id));
                    UUID recordId = rs.getObject("record_id", UUID.class);
                    if (recordId != null)
                        group.records().add(new RecordRow(recordId, rs.getObject("place_id", UUID.class)));
                },
                sql.args());
        ListSlice<StoryGroupRow> slice = ListSlice.of(List.copyOf(groups.values()), STORY_PAGE_SIZE, StoryCursor::of);
        return new ListSlice<>(storyViews(slice.items(), viewerId, hiddenIds), slice.nextCursor());
    }

    /**
     * 스토리에서 본 기록을 남깁니다(스토리 뷰어가 기록을 띄울 때마다). 다음 스토리 줄에서 그 맛객의 안 본 새 기록 수와 순서가 바뀝니다.
     * "안 본 새 기록" 기간(STORY_WINDOW_DAYS일) 밖의 기록은 순서에 쓰이지 않으므로 남기지 않고, 그 기간을 지난 내 줄도 이때 지웁니다(표가
     * 끝없이 늘지 않게). 볼 수 없는 기록(나만 보기·없는 기록·내 기록)이면 아무것도 하지 않습니다. 이미 남긴 기록이면 그대로 둡니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void markStorySeen(UUID viewerId, StorySeenRequest request) {
        UUID placeId = PlaceIdentifiers.uuidOrNull(request.placeId());
        UUID tasterId = PlaceIdentifiers.uuidOrNull(request.tasterId());
        Timestamp since = Timestamp.from(storySince());
        if (placeId != null && tasterId != null && !tasterId.equals(viewerId)) {
            jdbc.update(
                    """
                    INSERT INTO story_seen_records (account_id, record_id)
                    SELECT ?, r.record_id FROM restaurant_records r
                    WHERE r.place_id = ? AND r.account_id = ? AND r.visibility = 'PUBLIC' AND r.reg_dt >= ?
                    ON CONFLICT DO NOTHING
                    """,
                    viewerId,
                    placeId,
                    tasterId,
                    since);
        }
        jdbc.update(
                """
                DELETE FROM story_seen_records seen USING restaurant_records r
                WHERE seen.account_id = ? AND r.record_id = seen.record_id AND r.reg_dt < ?
                """,
                viewerId,
                since);
    }

    /**
     * 그 맛객이 공개로 기록한 장소를 최신순으로 20곳씩 보냅니다(맛객 프로필·추천 맛객 미리 보기, 2026-12-22 점검 6번: 그동안 모든 장소를
     * 한 번에 보냄). 카드의 lead가 그 맛객의 기록입니다. 신고로 가려진 맛객이면 본인 말고는 비어 있습니다. viewerId가 null이면 로그인하지
     * 않은 공개 보기(publicByTaster)로, 가려진 맛객은 늘 비어 있고 피하고 싶은 조건으로 거르지 않습니다. 장소 수("추천 맛집 N곳")는
     * 맛객 정보의 recordCount(같은 조건으로 센 수, 커뮤니티 TasterQuery)를 씁니다.
     *
     * @param cursor 앞 묶음 응답의 nextCursor
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public ListSlice<PlaceSummaryView> byTaster(String tasterId, UUID viewerId, String cursor) {
        UUID id = PlaceIdentifiers.uuidOrNull(tasterId);
        if (id == null) return new ListSlice<>(List.of(), null);
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        if (Arrays.asList(hiddenIds).contains(id.toString())) return new ListSlice<>(List.of(), null);
        RecordCursor after = RecordCursor.parse(cursor);
        Sql sql = new Sql()
                .add(
                        """
                        SELECT r.record_id, r.place_id, r.account_id, r.reg_dt FROM restaurant_records r
                        WHERE r.account_id = ? AND r.visibility = 'PUBLIC'
                          AND (?::timestamptz IS NULL OR (r.reg_dt, r.record_id) < (?::timestamptz, ?::uuid))
                          AND NOT """,
                        id,
                        after == null ? null : Timestamp.from(after.recordedAt()),
                        after == null ? null : Timestamp.from(after.recordedAt()),
                        after == null ? null : after.recordId())
                .add(avoidedPlaces.condition("r.place_id", viewerId, hiddenIds))
                .add(" ORDER BY r.reg_dt DESC, r.record_id DESC LIMIT ?", TASTER_PAGE_SIZE + 1);
        List<RecordRow> rows = jdbc.query(sql.text(), RECORD_ROW, sql.args());
        ListSlice<RecordRow> slice = ListSlice.of(rows, TASTER_PAGE_SIZE, RecordCursor::of);
        return new ListSlice<>(cards(slice.items(), viewerId, hiddenIds), slice.nextCursor());
    }

    /**
     * 로그인하지 않은 사람이 공유 링크로 연 맛객 프로필의 추천 맛집입니다(PublicPlaceController). 로그인한 목록(byTaster)과 같은
     * 공개 기록만이고, 보는 사람이 없으므로 본인 예외·피하고 싶은 조건 없이 봅니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public ListSlice<PlaceSummaryView> publicByTaster(String tasterId, String cursor) {
        return byTaster(tasterId, null, cursor);
    }

    /**
     * 맛객 프로필 "맛집 지도"의 핀입니다(2026-12-28: 보드 적용 전 맛집 지도를 되살림). 추천 맛집 목록(byTaster)과 같은 장소(그 맛객의
     * 공개 기록, 보는 사람이 피하는 장소 빼기, 가려진 맛객이면 본인 말고 비어 있음)를 지도 범위 안에서 배율에 맞춰 핀·묶음으로 보내고
     * (발견·내 지도와 같은 MapPinGrid, 어떤 장소도 버리지 않음), 모든 장소 수와 그 장소를 감싸는 범위를 함께 보냅니다. 지도 범위(area)가
     * 없으면 핀 없이 수와 범위만 보냅니다(화면이 그 범위로 지도를 처음 맞춤). viewerId가 null이면 로그인하지 않은 공개 보기입니다.
     * 내 프로필(viewerId가 그 맛객)이면 나만 보기 기록 장소도 넣습니다(2026-12-29: 내 프로필의 추천 맛집이 나만 보기 기록도 보여 줘
     * 지도와 수가 달랐음).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public TasterPins tasterPins(String tasterId, UUID viewerId, MapArea area, Integer zoomLevel) {
        TasterPins none = new TasterPins(List.of(), List.of(), 0, null);
        UUID id = PlaceIdentifiers.uuidOrNull(tasterId);
        if (id == null) return none;
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        if (Arrays.asList(hiddenIds).contains(id.toString())) return none;

        Sql summary = tasterPlaces(id, viewerId, hiddenIds)
                .add(
                        """
                         SELECT count(*) AS total_count,
                                min(latitude) AS min_latitude, max(latitude) AS max_latitude,
                                min(longitude) AS min_longitude, max(longitude) AS max_longitude
                         FROM scoped""");
        TasterPins totals = jdbc.queryForObject(
                summary.text(),
                (rs, row) -> rs.getInt("total_count") == 0
                        ? none
                        : new TasterPins(
                                List.of(),
                                List.of(),
                                rs.getInt("total_count"),
                                new MapArea(
                                        rs.getDouble("min_latitude"),
                                        rs.getDouble("min_longitude"),
                                        rs.getDouble("max_latitude"),
                                        rs.getDouble("max_longitude"))),
                summary.args());
        if (area == null || totals == null || totals.bounds() == null) return totals == null ? none : totals;

        MapPinGrid grid = MapPinGrid.of(zoomLevel);
        Sql sql = tasterPlaces(id, viewerId, hiddenIds)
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
        List<TasterPin> pins = new ArrayList<>();
        List<DiscoverCluster> clusters = new ArrayList<>();
        jdbc.query(
                sql.text(),
                (RowCallbackHandler) rs -> {
                    if (grid.isPin(rs.getInt("total_count"), rs.getInt("cell_count"))) {
                        pins.add(new TasterPin(
                                rs.getObject("place_id", UUID.class).toString(),
                                rs.getString("place_name"),
                                rs.getDouble("latitude"),
                                rs.getDouble("longitude")));
                    } else {
                        clusters.add(new DiscoverCluster(
                                rs.getDouble("cell_latitude"),
                                rs.getDouble("cell_longitude"),
                                rs.getInt("cell_count")));
                    }
                },
                sql.args());
        return new TasterPins(pins, clusters, totals.totalCount(), totals.bounds());
    }

    /**
     * 그 맛객이 공개로 기록한 장소(보는 사람이 피하는 장소 빼기)를 scoped CTE로 엽니다(칼럼 place_id·place_name·latitude·longitude).
     * byTaster와 같은 조건에, 보는 사람이 그 맛객 본인이면 나만 보기 기록도 넣습니다(viewerId가 null이면 그 비교는 거짓).
     * 계정마다 장소 하나에 기록은 하나라 장소가 겹치지 않습니다.
     */
    private Sql tasterPlaces(UUID tasterId, UUID viewerId, String[] hiddenIds) {
        return new Sql()
                .add(
                        """
                        WITH scoped AS (
                            SELECT p.place_id, p.place_name, p.latitude, p.longitude
                            FROM restaurant_records r JOIN restaurant_places p ON p.place_id = r.place_id
                            WHERE r.account_id = ? AND (r.visibility = 'PUBLIC' OR r.account_id = ?) AND NOT """,
                        tasterId,
                        viewerId)
                .add(avoidedPlaces.condition("r.place_id", viewerId, hiddenIds))
                .add(")");
    }

    /** "안 본 새 기록" 기간의 시작입니다. 휴대폰 시계가 틀려도 같은 기록이 새 기록으로 보이게 서버 시각으로 정합니다(2026-12-22 점검 13번). */
    private static Instant storySince() {
        return Instant.now().minus(Duration.ofDays(STORY_WINDOW_DAYS));
    }

    /** 기록 줄을 카드(장소 + 그 기록이 대표)로 바꿉니다. 같은 장소의 여러 기록은 카드가 따로 생깁니다. */
    private List<PlaceSummaryView> cards(List<RecordRow> rows, UUID viewerId, String[] hiddenIds) {
        return summaries.load(
                rows.stream()
                        .map(row -> new PlaceSummaryLoader.Row(row.placeId(), row.recordId(), null, null))
                        .toList(),
                viewerId,
                hiddenIds);
    }

    /**
     * 한 묶음 맛객들의 넘겨 볼 기록을 한 번에 카드로 바꿔 맛객마다 나눕니다. 안 본 새 기록이 있는 맛객은 오래된 것부터 넘겨 보므로 SQL이
     * 최신순으로 준 기록을 뒤집습니다.
     */
    private List<StoryGroupView> storyViews(List<StoryGroupRow> groups, UUID viewerId, String[] hiddenIds) {
        Map<String, List<PlaceSummaryView>> byTaster = new LinkedHashMap<>();
        cards(groups.stream().flatMap(group -> group.records().stream()).toList(), viewerId, hiddenIds)
                .forEach(card -> byTaster.computeIfAbsent(card.lead().tasterId(), id -> new ArrayList<>())
                        .add(card));
        return groups.stream()
                .map(group -> {
                    List<PlaceSummaryView> records = new ArrayList<>(
                            byTaster.getOrDefault(group.tasterId().toString(), List.of()));
                    if (group.unseenCount() > 0) records = records.reversed();
                    return new StoryGroupView(group.tasterId().toString(), group.unseenCount(), List.copyOf(records));
                })
                .toList();
    }

    private static StoryGroupRow storyGroup(ResultSet rs, UUID tasterId) {
        try {
            return new StoryGroupRow(
                    tasterId,
                    rs.getInt("fresh"),
                    rs.getInt("unseen_count"),
                    rs.getObject("latest_at", OffsetDateTime.class).toInstant(),
                    rs.getInt("shown_count"),
                    rs.getObject("subscribed_at", OffsetDateTime.class).toInstant(),
                    new ArrayList<>());
        } catch (SQLException failure) {
            throw new IllegalStateException(failure);
        }
    }

    private record RecordRow(UUID recordId, UUID placeId, OffsetDateTime recordedAt) {
        RecordRow(UUID recordId, UUID placeId) {
            this(recordId, placeId, null);
        }
    }

    private static final RowMapper<RecordRow> RECORD_ROW = (rs, row) -> new RecordRow(
            rs.getObject("record_id", UUID.class),
            rs.getObject("place_id", UUID.class),
            rs.getObject("reg_dt", OffsetDateTime.class));

    /** 스토리 줄 맛객 한 명과 그 순서 열쇠(fresh·latestAt·shownCount·subscribedAt), 넘겨 볼 기록(최신순)입니다. */
    private record StoryGroupRow(
            UUID tasterId,
            int fresh,
            int unseenCount,
            Instant latestAt,
            int shownCount,
            Instant subscribedAt,
            List<RecordRow> records) {}

    /** 피드·맛객 추천 맛집 더 보기 위치: 마지막으로 보낸 기록의 남긴 시각과 기록 ID를 "시각|ID" 글자로 주고받습니다. */
    private record RecordCursor(Instant recordedAt, UUID recordId) {
        static String of(RecordRow row) {
            return row.recordedAt().toInstant() + "|" + row.recordId();
        }

        static RecordCursor parse(String value) {
            if (value == null || !value.contains("|")) return null;
            String[] parts = value.split("\\|", 2);
            try {
                return new RecordCursor(Instant.parse(parts[0]), UUID.fromString(parts[1]));
            } catch (RuntimeException invalid) {
                return null;
            }
        }
    }

    /**
     * 스토리 줄 이어 볼 위치: 앞 묶음 마지막 맛객의 순서 열쇠 네 칸과 맛객 ID를 쉼표로 이어 주고받습니다(안 본 새 기록이 있는지 1·0, 가장
     * 최근 넘겨 볼 기록 시각, 넘겨 볼 기록 수, 구독 시작 시각, 맛객 ID). 순서가 본 기록에 따라 바뀌므로 시각 하나로는 자리를 못 정합니다.
     */
    private record StoryCursor(int fresh, Instant latestAt, int shownCount, Instant subscribedAt, UUID tasterId) {
        static String of(StoryGroupRow row) {
            return row.fresh() + "," + row.latestAt() + "," + row.shownCount() + "," + row.subscribedAt() + ","
                    + row.tasterId();
        }

        static StoryCursor parse(String value) {
            if (value == null || value.isBlank()) return null;
            String[] parts = value.split(",", -1);
            if (parts.length != 5) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
            try {
                return new StoryCursor(
                        Integer.parseInt(parts[0]),
                        Instant.parse(parts[1]),
                        Integer.parseInt(parts[2]),
                        Instant.parse(parts[3]),
                        UUID.fromString(parts[4]));
            } catch (RuntimeException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
            }
        }
    }
}
