package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.location.GeoDistance;
import kr.matdagong.place.profile.AvoidedPlaces;
import kr.matdagong.place.profile.HiddenTasters;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 화면마다 필요한 장소만 나눠 보내는 조회입니다(2026-12-14, 앱을 켤 때 모든 장소와 모든 공개 기록을 한 번에 받던 것을 나눔).
 * 피드는 기록을 최신순으로 한 묶음씩, 맛객 프로필은 그 맛객의 공개 기록만, 내 지도는 내가 표시한 곳만, 맛객 탭 숫자는 서버가 센 값만
 * 보냅니다. 발견 지도는 PlaceQueryService.search가 보이는 지도 범위만 보냅니다. 모두 공개 기록만 담고 신고로 가려진 맛객의
 * 기록은 뺍니다(loader의 PUBLIC_ONLY·hiddenIds). 내 지도 말고는 내가 고른 피하고 싶은 조건을 맛객 대부분이 고른 장소도 묶음을
 * 자르기 전에 뺍니다(AvoidedPlaces, 화면에서 거르면 한 묶음 수가 모자라 보임).
 */
@Service
public class PlaceBrowseService {
    /** 피드 한 묶음 최대 수(화면 FEED_PAGE_SIZE보다 넉넉히). 스토리는 기간 안의 기록을 이만큼까지 한 번에 받습니다. */
    static final int MAX_FEED_LIMIT = 200;
    /** 스토리: 안 본 새 기록이 없을 때 보여 줄 맛객별 최근 기록 수. 화면과 같은 값입니다(shared/app-rules.json). */
    static final int STORY_LATEST_PER_TASTER = AppRules.STORY_LATEST_PER_TASTER;
    /** 스토리: 기간 안 기록을 맛객별로 이만큼까지 보냅니다(화면은 안 본 것 중 STORY_LIMIT 10개만 넘겨 봄, 본 기록 기억은 50개). */
    static final int STORY_MAX_PER_TASTER = 30;
    /** 맛객 탭 "내 주변" 거리(m). 화면 안내 문구와 같은 값입니다(shared/app-rules.json). */
    static final int NEARBY_RADIUS_METERS = AppRules.PLACE_NEARBY_RADIUS_METERS;
    /** 카페·디저트 가게 분류 글자. 화면 models/place isCafeCategory와 같은 목록입니다(shared/app-rules.json). */
    private static final List<String> CAFE_WORDS = AppRules.PLACE_CAFE_CATEGORY_WORDS;

    private final JdbcTemplate jdbc;
    private final PlaceViewLoader loader;
    private final HiddenTasters hiddenTasters;
    private final AvoidedPlaces avoidedPlaces;

    public PlaceBrowseService(
            @PlaceDatabase JdbcTemplate jdbc,
            PlaceViewLoader loader,
            HiddenTasters hiddenTasters,
            AvoidedPlaces avoidedPlaces) {
        this.jdbc = jdbc;
        this.loader = loader;
        this.hiddenTasters = hiddenTasters;
        this.avoidedPlaces = avoidedPlaces;
    }

    /**
     * 다른 맛객의 공개 기록을 최신순(남긴 시각, 같으면 기록 ID)으로 한 묶음 보냅니다. tasterIds가 있으면 그 맛객들(구독 탭·스토리)만,
     * since가 있으면 그 뒤 기록만(스토리 기간), before가 있으면 그 기록 다음부터(더 보기) 보냅니다. 내 기록은 넣지 않습니다.
     * 장소는 그 장소의 공개 기록 전부를 담고, 화면은 tasterId로 카드에 쓸 기록을 고릅니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public FeedPage feed(UUID viewerId, FeedRequest request) {
        int limit = Math.max(1, Math.min(request.limit(), MAX_FEED_LIMIT));
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        FeedCursor cursor = FeedCursor.parse(request.before());
        String[] tasterIds = request.tasterIds() == null
                ? null
                : request.tasterIds().stream()
                        .map(PlaceIdentifiers::uuidOrNull)
                        .filter(Objects::nonNull)
                        .map(UUID::toString)
                        .toArray(String[]::new);
        if (tasterIds != null && tasterIds.length == 0) return new FeedPage(List.of(), null);
        String[] avoidedIds = avoidedPlaces.idsFor(viewerId, hiddenIds);
        List<FeedRow> rows = jdbc.query(
                """
                SELECT r.record_id, r.place_id, r.account_id, r.reg_dt FROM restaurant_records r
                WHERE r.visibility = 'PUBLIC' AND r.account_id <> ?
                  AND NOT (r.account_id = ANY(?::uuid[])) AND NOT (r.place_id = ANY(?::uuid[]))
                  AND (?::uuid[] IS NULL OR r.account_id = ANY(?::uuid[]))
                  AND (?::timestamptz IS NULL OR (r.reg_dt, r.record_id) < (?::timestamptz, ?::uuid))
                ORDER BY r.reg_dt DESC, r.record_id DESC
                LIMIT ?
                """,
                FEED_ROW,
                viewerId,
                hiddenIds,
                avoidedIds,
                tasterIds,
                tasterIds,
                cursor == null ? null : Timestamp.from(cursor.recordedAt()),
                cursor == null ? null : Timestamp.from(cursor.recordedAt()),
                cursor == null ? null : cursor.recordId(),
                limit + 1);
        boolean hasMore = rows.size() > limit;
        List<FeedRow> shown = hasMore ? rows.subList(0, limit) : rows;
        String next = hasMore ? FeedCursor.of(shown.getLast()) : null;
        return new FeedPage(feedItems(shown, viewerId, hiddenIds), next);
    }

    /**
     * 구독한 맛객 스토리 재료입니다. 맛객마다 since 뒤 공개 기록(최대 STORY_MAX_PER_TASTER)과, 기간과 상관없이 가장 최근
     * STORY_LATEST_PER_TASTER개를 최신순으로 보냅니다(화면 feedRecords storyRecords: 안 본 새 기록이 없으면 최근 몇 개를 보여 줌).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<FeedItem> stories(UUID viewerId, StoryRequest request) {
        String[] tasterIds = request.tasterIds().stream()
                .map(PlaceIdentifiers::uuidOrNull)
                .filter(Objects::nonNull)
                .map(UUID::toString)
                .toArray(String[]::new);
        Timestamp since = timestamp(request.since());
        if (tasterIds.length == 0 || since == null) return List.of();
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        String[] avoidedIds = avoidedPlaces.idsFor(viewerId, hiddenIds);
        List<FeedRow> rows = jdbc.query(
                """
                SELECT record_id, place_id, account_id, reg_dt FROM (
                    SELECT r.record_id, r.place_id, r.account_id, r.reg_dt,
                           row_number() OVER (PARTITION BY r.account_id ORDER BY r.reg_dt DESC, r.record_id DESC) AS rank_no
                    FROM restaurant_records r
                    WHERE r.visibility = 'PUBLIC' AND r.account_id <> ? AND r.account_id = ANY(?::uuid[])
                      AND NOT (r.account_id = ANY(?::uuid[])) AND NOT (r.place_id = ANY(?::uuid[]))
                ) ranked
                WHERE rank_no <= ? AND (rank_no <= ? OR reg_dt >= ?)
                ORDER BY reg_dt DESC, record_id DESC
                """,
                FEED_ROW,
                viewerId,
                tasterIds,
                hiddenIds,
                avoidedIds,
                STORY_MAX_PER_TASTER,
                STORY_LATEST_PER_TASTER,
                since);
        return feedItems(rows, viewerId, hiddenIds);
    }

    /** 기록 줄을 피드 카드(장소 + 맛객 ID)로 바꿉니다. 장소는 한 번에 읽고, 같은 장소의 여러 기록은 같은 장소를 함께 씁니다. */
    private List<FeedItem> feedItems(List<FeedRow> rows, UUID viewerId, String[] hiddenIds) {
        List<UUID> placeIds = new ArrayList<>(
                rows.stream().map(FeedRow::placeId).collect(Collectors.toCollection(LinkedHashSet::new)));
        Map<String, PlaceView> places =
                loader.load(placeIds, viewerId, PlaceViewLoader.RecordScope.PUBLIC_ONLY, hiddenIds).stream()
                        .collect(Collectors.toMap(PlaceView::id, Function.identity()));
        return rows.stream()
                .filter(row -> places.containsKey(row.placeId().toString()))
                .map(row -> new FeedItem(
                        places.get(row.placeId().toString()), row.accountId().toString()))
                .toList();
    }

    /**
     * 그 맛객이 공개로 기록한 장소입니다(맛객 프로필·추천 맛집). 신고로 가려진 맛객이면 본인 말고는 비어 있습니다. viewerId가
     * null이면 로그인하지 않은 공개 보기(publicByTaster)로, 가려진 맛객은 늘 비어 있고 피하고 싶은 조건으로 거르지 않습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<PlaceView> byTaster(String tasterId, UUID viewerId) {
        UUID id = PlaceIdentifiers.uuidOrNull(tasterId);
        if (id == null) return List.of();
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        if (Arrays.asList(hiddenIds).contains(id.toString())) return List.of();
        List<UUID> ids = jdbc.queryForList(
                """
                SELECT place_id FROM restaurant_records
                WHERE account_id = ? AND visibility = 'PUBLIC' AND NOT (place_id = ANY(?::uuid[]))
                ORDER BY reg_dt DESC
                """,
                UUID.class,
                id,
                avoidedPlaces.idsFor(viewerId, hiddenIds));
        return loader.load(ids, viewerId, PlaceViewLoader.RecordScope.PUBLIC_ONLY, hiddenIds);
    }

    /**
     * 로그인하지 않은 사람이 공유 링크로 연 맛객 프로필의 추천 맛집입니다(PublicPlaceController). 로그인한 목록(byTaster)과 같은
     * 공개 기록만이고, 보는 사람이 없으므로 본인 예외·피하고 싶은 조건 없이 봅니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<PlaceView> publicByTaster(String tasterId) {
        return byTaster(tasterId, null);
    }

    /**
     * 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소입니다(내 지도·나 탭·별로였던 곳). 내 기록은 따로(/records/mine) 받으므로
     * 여기에는 공개 기록만 담습니다. 지도 범위와 상관없이 모두 보냅니다(내 장소는 내가 고른 곳이라 수가 적음).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<PlaceView> marked(UUID viewerId) {
        List<UUID> ids = jdbc.queryForList(
                """
                SELECT place_id FROM user_place_likes WHERE account_id = ?
                UNION SELECT place_id FROM user_place_visits WHERE account_id = ?
                UNION SELECT place_id FROM user_place_dislikes WHERE account_id = ?
                """,
                UUID.class,
                viewerId,
                viewerId,
                viewerId);
        return loader.load(ids, viewerId, PlaceViewLoader.RecordScope.PUBLIC_ONLY);
    }

    /**
     * 맛객 탭 숫자를 서버에서 셉니다(공개 기록만, 가려진 맛객·내 기록 제외). 기록 수와 카페·디저트 가게 수(분야 정하기), 내 위치
     * 5km 안 기록 수(내 주변), 내 활동 지역 주소 안 기록 수(내 지역)입니다. 화면에는 맛객별 숫자만 보냅니다. 기록마다 줄을 읽어
     * 서버에서 세지 않고 DB가 맛객별로 묶어 세므로(2026-12-18) 응답과 DB에서 읽는 줄이 기록 수가 아니라 맛객 수만큼입니다.
     * 맛객 탭 목록의 거르기·정렬 재료라 나눠 보내지 않습니다(TasterService.MAX_LISTED_TASTERS 설명).
     *
     * @param areas 내 활동 지역. 주소를 공백으로 나눈 첫 낱말이 시·도 이름(짧은 이름·공식 이름) 중 하나이고, 그 아래 이름은 주소 낱말에
     *     모두 있어야 합니다(화면 models/region regionContains와 같은 기준, 시·도 이름 바꾸기는 화면이 해서 보냄).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<TasterRecordStats> tasterStats(
            UUID viewerId, Double latitude, Double longitude, List<AreaMatch> areas) {
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        List<Object> args = new ArrayList<>();
        // 분류에 카페 글자 중 하나라도 들어 있으면 카페입니다(화면 models/place isCafeCategory와 같음).
        args.add(CAFE_WORDS.toArray(String[]::new));
        String nearby = "0";
        if (latitude != null && longitude != null) {
            nearby =
                    "count(*) FILTER (WHERE %s <= ?)".formatted(GeoDistance.sql("?", "?", "p.latitude", "p.longitude"));
            // GeoDistance.sql의 자리표시자 순서: 받은 위도(위도 차이), 받은 위도(cos), 받은 경도
            args.add(latitude);
            args.add(latitude);
            args.add(longitude);
            args.add(NEARBY_RADIUS_METERS);
        }
        String area = "0";
        if (!areas.isEmpty()) {
            List<String> anyArea = new ArrayList<>();
            for (AreaMatch match : areas) {
                anyArea.add("(address.words[1] = ANY(?::text[]) AND address.words @> ?::text[])");
                args.add(match.sidoNames().toArray(String[]::new));
                args.add((match.parts() == null ? List.<String>of() : match.parts()).toArray(String[]::new));
            }
            area = "count(*) FILTER (WHERE %s)".formatted(String.join(" OR ", anyArea));
        }
        args.add(viewerId);
        args.add(hiddenIds);
        return jdbc.query(
                """
                SELECT r.account_id, count(*) AS record_count,
                       count(*) FILTER (
                           WHERE EXISTS (SELECT 1 FROM unnest(?::text[]) word WHERE strpos(p.category, word) > 0)
                       ) AS cafe_count,
                       %s AS nearby_count,
                       %s AS area_count
                FROM restaurant_records r
                JOIN restaurant_places p ON p.place_id = r.place_id
                -- 주소 낱말: 앞뒤 공백을 떼고 공백 묶음으로 나눔(빈 주소는 낱말 하나 ''라 어느 지역에도 들지 않음)
                CROSS JOIN LATERAL (
                    SELECT regexp_split_to_array(regexp_replace(COALESCE(p.address, ''), '^\\s+|\\s+$', '', 'g'), '\\s+')
                        AS words
                ) address
                WHERE r.visibility = 'PUBLIC' AND r.account_id <> ? AND NOT (r.account_id = ANY(?::uuid[]))
                GROUP BY r.account_id
                """
                        .formatted(nearby, area),
                (rs, row) -> new TasterRecordStats(
                        rs.getObject("account_id", UUID.class).toString(),
                        rs.getInt("record_count"),
                        rs.getInt("cafe_count"),
                        rs.getInt("nearby_count"),
                        rs.getInt("area_count")),
                args.toArray());
    }

    private static Timestamp timestamp(String iso) {
        if (iso == null || iso.isBlank()) return null;
        try {
            return Timestamp.from(Instant.parse(iso));
        } catch (RuntimeException invalid) {
            return null;
        }
    }

    private record FeedRow(UUID recordId, UUID placeId, UUID accountId, OffsetDateTime recordedAt) {}

    private static final RowMapper<FeedRow> FEED_ROW = (rs, row) -> new FeedRow(
            rs.getObject("record_id", UUID.class),
            rs.getObject("place_id", UUID.class),
            rs.getObject("account_id", UUID.class),
            rs.getObject("reg_dt", OffsetDateTime.class));

    /** 피드 더 보기 위치: 마지막으로 보낸 기록의 남긴 시각과 기록 ID를 "시각|ID" 글자로 주고받습니다. */
    private record FeedCursor(Instant recordedAt, UUID recordId) {
        static String of(FeedRow row) {
            return row.recordedAt().toInstant() + "|" + row.recordId();
        }

        static FeedCursor parse(String value) {
            if (value == null || !value.contains("|")) return null;
            String[] parts = value.split("\\|", 2);
            try {
                return new FeedCursor(Instant.parse(parts[0]), UUID.fromString(parts[1]));
            } catch (RuntimeException invalid) {
                return null;
            }
        }
    }
}
