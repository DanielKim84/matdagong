package kr.matdagong.place.profile;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.module.PlaceDirectory.AreaMatch;
import kr.matdagong.common.module.PlaceDirectory.RecordArea;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.location.GeoDistance;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 맛객 탭이 쓰는 맛객별 공개 기록 수를 장소 DB에서 셉니다. 맛객 목록(커뮤니티 TasterQuery)은 DB가 달라 기록을 직접 읽지 못하므로
 * <ul>
 *   <li>맛객마다의 전체 공개 기록 수·카페 수는 기록이 바뀔 때 그 맛객 한 명만 다시 세어 커뮤니티 집계 표에 적어 둡니다({@link #sync},
 *       PlaceRecordController가 저장 트랜잭션이 끝난 뒤 부름). 서버를 켤 때와 매일 새벽에는 모두 다시 세어 맞춥니다({@link #syncAll},
 *       적기가 실패했거나 가게 분류가 바뀐 것을 바로잡음).
 *   <li>보는 사람마다 달라지는 수(피하고 싶은 조건으로 빠지는 장소의 기록 수, 내 주변·내 지역 안 기록 수)만 요청 때 셉니다.
 * </ul>
 * 모두 공개 기록만 세고, 계정마다 장소 하나에 기록은 하나라 기록 수가 곧 장소 수입니다(2026-12-18 점검 5·12번).
 */
@Component
public class TasterRecordCounts {
    private static final Logger log = LoggerFactory.getLogger(TasterRecordCounts.class);

    /** 맛객 탭 "내 주변" 거리(m). 화면 안내 문구와 같은 값입니다(shared/app-rules.json). */
    static final int NEARBY_RADIUS_METERS = AppRules.PLACE_NEARBY_RADIUS_METERS;
    /** 위도 1도의 대략 거리(m). 반경 계산 전에 위경도 색인으로 좁힐 네모를 잡을 때만 씁니다(넉넉히 잡고 정확한 거리는 GeoDistance). */
    private static final double METERS_PER_DEGREE = 111_000;

    /**
     * 공개 기록 수와 그중 카페·디저트 가게 수입니다. 분류에 카페 글자(shared/app-rules.json place.cafeCategoryWords, 화면 models/place
     * isCafeCategory와 같은 목록) 중 하나라도 들어 있으면 카페입니다. %s는 더 거를 조건이고, 첫 ?는 카페 글자 배열입니다.
     */
    private static final String COUNTS =
            """
            SELECT r.account_id, count(*) AS record_count,
                   count(*) FILTER (
                       WHERE EXISTS (SELECT 1 FROM unnest(?::text[]) word WHERE strpos(p.category, word) > 0)
                   ) AS cafe_count
            FROM restaurant_records r
            JOIN restaurant_places p ON p.place_id = r.place_id
            WHERE r.visibility = 'PUBLIC' AND %s
            GROUP BY r.account_id
            """;

    private static final String[] CAFE_WORDS = AppRules.PLACE_CAFE_CATEGORY_WORDS.toArray(String[]::new);

    private final JdbcTemplate jdbc;
    private final TasterDirectory tasters;
    private final HiddenTasters hiddenTasters;
    private final AvoidedPlaces avoidedPlaces;

    public TasterRecordCounts(
            @PlaceDatabase JdbcTemplate jdbc,
            TasterDirectory tasters,
            HiddenTasters hiddenTasters,
            AvoidedPlaces avoidedPlaces) {
        this.jdbc = jdbc;
        this.tasters = tasters;
        this.hiddenTasters = hiddenTasters;
        this.avoidedPlaces = avoidedPlaces;
    }

    /**
     * 그 맛객의 공개 기록 수를 다시 세어 커뮤니티 집계 표에 적습니다. 기록 저장 트랜잭션이 끝난 뒤 부르고, 실패해도 저장 응답은 바꾸지
     * 않고 남기기만 합니다(다음 기록 저장이나 새벽 다시 세기가 맞춤).
     */
    public void sync(UUID accountId) {
        try {
            tasters.saveRecordCounts(accountId, countsOf(accountId));
        } catch (RuntimeException failure) {
            log.warn("맛객 기록 수를 맛객 목록에 적지 못했어요(새벽에 다시 맞춥니다).", failure);
        }
    }

    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public PublicRecordCounts countsOf(UUID accountId) {
        return count("r.account_id = ?", CAFE_WORDS, accountId).getOrDefault(accountId, PublicRecordCounts.NONE);
    }

    /** 모든 맛객의 공개 기록 수를 다시 세어 집계 표를 통째로 맞춥니다. 서버를 켤 때(처음 값 채우기 포함)와 매일 새벽에 돕니다. */
    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "0 35 4 * * *", zone = KoreaTime.ZONE_NAME)
    public void syncAll() {
        try {
            tasters.replaceRecordCounts(count("true", (Object) CAFE_WORDS));
        } catch (RuntimeException failure) {
            log.warn("맛객 기록 수를 모두 다시 세지 못했어요.", failure);
        }
    }

    /**
     * 보는 사람이 고른 피하고 싶은 조건 때문에 그 사람 목록에서 빠지는 장소(AvoidedPlaces)에 맛객마다 남긴 공개 기록 수입니다(맛객 목록이
     * 기록 수·분야에서 뺌). 발견·피드·맛객 프로필 목록과 같은 조건(AvoidedPlaces.condition)을 SQL 안에 넣어 셉니다. 고른 조건이 없으면 DB를
     * 읽지 않습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Map<UUID, PublicRecordCounts> avoidedRecordCounts(UUID viewerId) {
        Sql avoided = avoidedPlaces.condition("r.place_id", viewerId, hiddenTasters.idsExcept(viewerId));
        if (AvoidedPlaces.isNone(avoided)) return Map.of();
        return count(
                avoided.text(),
                new Sql().add("", (Object) CAFE_WORDS).add(avoided).args());
    }

    /**
     * 맛객 탭 "내 주변"(위치 반경 안)·"내 지역"(활동 지역 주소 안)에 남긴 공개 기록 수입니다. 보는 사람 자신·신고로 가려진 맛객·보는 사람이
     * 피하는 장소의 기록은 세지 않습니다. 둘 다 있으면 어느 한쪽에 드는 기록을 셉니다(화면은 하나만 보냄).
     *
     * <p>내 지역: 주소를 공백으로 나눈 첫 낱말이 지역의 시·도 이름(짧은 이름·공식 이름) 중 하나이고, 그 아래 이름이 주소 낱말에 모두
     * 있어야 합니다(화면 models/region areaMatchOf가 보낸 모양).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Map<UUID, Integer> scopedRecordCounts(UUID viewerId, RecordArea area) {
        List<String> anyOf = new ArrayList<>();
        List<Object> args = new ArrayList<>();
        if (area.hasPosition()) {
            // 위경도 색인(idx_restaurant_places_lat_lng)으로 반경을 감싼 네모 안만 먼저 고르고, 그 안에서 정확한 거리로 거릅니다.
            double latitudeSpan = NEARBY_RADIUS_METERS / METERS_PER_DEGREE;
            double longitudeSpan = latitudeSpan / Math.max(0.01, Math.cos(Math.toRadians(area.latitude())));
            anyOf.add("(p.latitude BETWEEN ? AND ? AND p.longitude BETWEEN ? AND ? AND %s <= ?)"
                    .formatted(GeoDistance.sql("?", "?", "p.latitude", "p.longitude")));
            args.add(area.latitude() - latitudeSpan);
            args.add(area.latitude() + latitudeSpan);
            args.add(area.longitude() - longitudeSpan);
            args.add(area.longitude() + longitudeSpan);
            // GeoDistance.sql의 자리표시자 순서: 받은 위도(위도 차이), 받은 위도(cos), 받은 경도
            args.add(area.latitude());
            args.add(area.latitude());
            args.add(area.longitude());
            args.add(NEARBY_RADIUS_METERS);
        }
        for (AreaMatch match : area.areas()) {
            // 주소 낱말: 앞뒤 공백을 떼고 공백 묶음으로 나눔(빈 주소는 낱말 하나 ''라 어느 지역에도 들지 않음)
            anyOf.add("""
                    (address.words[1] = ANY(?::text[]) AND address.words @> ?::text[])""");
            args.add(match.sidoNames().toArray(String[]::new));
            args.add(match.parts().toArray(String[]::new));
        }
        if (anyOf.isEmpty()) return Map.of();
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        args.add(viewerId);
        args.add(hiddenIds);
        Sql avoided = avoidedPlaces.condition("r.place_id", viewerId, hiddenIds);
        args.addAll(List.of(avoided.args()));
        Map<UUID, Integer> counts = new HashMap<>();
        jdbc.query(
                """
                SELECT r.account_id, count(*) AS scope_count
                FROM restaurant_records r
                JOIN restaurant_places p ON p.place_id = r.place_id
                CROSS JOIN LATERAL (
                    SELECT regexp_split_to_array(regexp_replace(COALESCE(p.address, ''), '^\\s+|\\s+$', '', 'g'), '\\s+')
                        AS words
                ) address
                WHERE r.visibility = 'PUBLIC' AND (%s)
                  AND r.account_id <> ? AND NOT (r.account_id = ANY(?::uuid[])) AND NOT %s
                GROUP BY r.account_id
                """
                        .formatted(String.join(" OR ", anyOf), avoided.text()),
                rs -> {
                    counts.put(rs.getObject("account_id", UUID.class), rs.getInt("scope_count"));
                },
                args.toArray());
        return counts;
    }

    /** {@link #COUNTS}를 condition으로 걸러 맛객별로 셉니다. args는 카페 글자 배열 다음에 condition의 값입니다. */
    private Map<UUID, PublicRecordCounts> count(String condition, Object... args) {
        Map<UUID, PublicRecordCounts> counts = new HashMap<>();
        jdbc.query(
                COUNTS.formatted(condition),
                rs -> {
                    counts.put(
                            rs.getObject("account_id", UUID.class),
                            new PublicRecordCounts(rs.getInt("record_count"), rs.getInt("cafe_count")));
                },
                args);
        return counts;
    }
}
