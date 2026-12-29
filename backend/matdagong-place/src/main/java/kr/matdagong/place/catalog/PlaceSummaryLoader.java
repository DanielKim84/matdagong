package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.media.PlaceMediaUrls;
import kr.matdagong.place.profile.HiddenTasters;
import kr.matdagong.place.trust.TasterAffinity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 목록 한 줄(PlaceSummaryView)을 조립합니다(2026-12-22 점검 4번). 그동안 목록도 상세처럼 장소마다 모든 기록과 메뉴·태그·사진을 담았는데
 * (PlaceViewLoader.load), 이제 목록마다 고른 기록 한두 개(대표 기록·내 기록)와 기록 수·대표 사진만 담습니다. 어떤 기록을 대표로 세울지는
 * 부르는 쪽이 정해 {@link Row}로 넘기고(발견은 PlaceDiscoverService, 피드·맛객 추천 맛집은 그 카드의 기록), 내 장소 목록·카카오 가게
 * 찾기(MyPlaceService)는 {@link #ledRows}로 서버 추천 순서의 대표를 찾습니다. 장소 한 번, 기록 한 번, 모두 두 번만 조회합니다.
 *
 * <p>누가 어떤 기록을 볼 수 있는지는 PlaceViewLoader와 같습니다: 다른 사람의 나만 보기 기록과 신고로 가려진 맛객의 기록은 담지 않고, 내
 * 기록은 공개 범위와 상관없이 담습니다(내 장소 목록). 대표 사진은 대표 기록 → 내 기록 → 그 장소의 다른 보이는 기록 순입니다.
 */
@Component
public class PlaceSummaryLoader {
    /**
     * 목록 한 줄로 만들 장소와 그 줄에 담을 기록입니다.
     *
     * @param leadRecordId 카드의 대표 기록(다른 맛객 기록이 없으면 null)
     * @param mineRecordId 내 기록(담지 않으면 null)
     * @param recordCount 카드 "외 N명"의 수. null이면 보는 사람을 뺀 다른 맛객의 보이는 공개 기록을 셉니다(발견은 고른 관계 안의 수를 넘김).
     */
    public record Row(UUID placeId, UUID leadRecordId, UUID mineRecordId, Integer recordCount) {}

    private final JdbcTemplate jdbc;
    private final OperationSettings settings;
    private final TasterDirectory tasters;
    private final HiddenTasters hiddenTasters;

    public PlaceSummaryLoader(
            @PlaceDatabase JdbcTemplate jdbc,
            OperationSettings settings,
            TasterDirectory tasters,
            HiddenTasters hiddenTasters) {
        this.jdbc = jdbc;
        this.settings = settings;
        this.tasters = tasters;
        this.hiddenTasters = hiddenTasters;
    }

    /**
     * 장소마다 서버 추천 순서의 대표 기록(withMine이면 내 기록도)을 찾아 목록 줄을 만듭니다(내 장소 목록·카카오 가게 찾기, MyPlaceService).
     * 가려진 맛객은 여기서 읽습니다.
     */
    public List<PlaceSummaryView> loadLed(List<UUID> placeIds, UUID viewerId, boolean withMine) {
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        Set<UUID> subscribed = tasters.subscribedTasters(viewerId);
        return load(ledRows(placeIds, viewerId, hiddenIds, withMine, subscribed), viewerId, hiddenIds, subscribed);
    }

    /**
     * rows 순서대로 목록 줄을 만듭니다. 없는 장소는 빠집니다. 같은 장소가 여러 번 와도(피드의 같은 장소 두 기록) 줄마다 만듭니다.
     *
     * @param hiddenIds 신고로 가려진 맛객(HiddenTasters.idsExcept). 기록 수·대표 사진에서 뺍니다.
     */
    public List<PlaceSummaryView> load(List<Row> rows, UUID viewerId, String[] hiddenIds) {
        if (rows.isEmpty()) return List.of();
        // 로그인하지 않고 보는 공유 프로필(viewerId null)은 구독이 없어 읽지 않습니다.
        return load(rows, viewerId, hiddenIds, viewerId == null ? Set.of() : tasters.subscribedTasters(viewerId));
    }

    /**
     * 보는 사람이 구독한 맛객(subscribed)을 이미 읽은 쪽이 다시 읽지 않도록 넘겨 받는 모양입니다. 장소마다 구독한 맛객 가운데 보이는 공개
     * 기록을 남긴 수와 가장 나중에 기록한 한 명을 함께 구합니다(카드 사진 위 "구독 N명" 알약).
     */
    public List<PlaceSummaryView> load(List<Row> rows, UUID viewerId, String[] hiddenIds, Set<UUID> subscribed) {
        if (rows.isEmpty()) return List.of();
        String[] placeIds =
                JdbcArrays.uuidParam(rows.stream().map(Row::placeId).distinct().toList());
        Map<UUID, PlaceRow> places = new HashMap<>();
        jdbc.query(
                """
                SELECT p.place_id, p.provider_code, p.provider_place_id, p.place_name, p.category, p.address,
                       p.latitude, p.longitude, p.provider_phone, p.provider_url, p.road_address, p.lot_address, p.closed_at,
                       (SELECT count(*) FROM restaurant_records r
                        WHERE r.place_id = p.place_id AND r.visibility = 'PUBLIC' AND r.account_id IS DISTINCT FROM ?::uuid
                          AND NOT (r.account_id = ANY(?::uuid[]))) AS other_count,
                       fallback.photo_id AS fallback_photo_id,
                       sub.subscribed_count, sub.subscribed_taster_id
                FROM restaurant_places p
                LEFT JOIN LATERAL (
                    SELECT ph.photo_id FROM restaurant_records r
                    JOIN restaurant_record_photos ph ON ph.record_id = r.record_id
                    WHERE r.place_id = p.place_id
                      AND ((r.visibility = 'PUBLIC' AND NOT (r.account_id = ANY(?::uuid[]))) OR r.account_id = ?::uuid)
                    ORDER BY (r.account_id = ?::uuid) IS TRUE, r.reg_dt DESC, ph.sort_no
                    LIMIT 1
                ) fallback ON true
                LEFT JOIN LATERAL (
                    SELECT count(*) AS subscribed_count,
                           (array_agg(r.account_id ORDER BY r.reg_dt DESC, r.record_id DESC))[1] AS subscribed_taster_id
                    FROM restaurant_records r
                    WHERE r.place_id = p.place_id AND r.visibility = 'PUBLIC'
                      AND r.account_id = ANY(?::uuid[]) AND NOT (r.account_id = ANY(?::uuid[]))
                ) sub ON true
                WHERE p.place_id = ANY(?::uuid[])
                """,
                rs -> {
                    UUID placeId = rs.getObject("place_id", UUID.class);
                    places.put(placeId, new PlaceRow(rs, placeId));
                },
                viewerId,
                hiddenIds,
                hiddenIds,
                viewerId,
                viewerId,
                JdbcArrays.uuidParam(subscribed),
                hiddenIds,
                placeIds);

        String[] recordIds = JdbcArrays.uuidParam(rows.stream()
                .flatMap(row -> Stream.of(row.leadRecordId(), row.mineRecordId()))
                .filter(Objects::nonNull)
                .distinct()
                .toList());
        Map<UUID, RecordRow> records = new HashMap<>();
        if (recordIds.length > 0) {
            jdbc.query(
                    """
                    SELECT r.record_id, r.account_id, r.author_name, r.reason, r.visibility, r.reg_dt, r.edited_at,
                           (SELECT ph.photo_id FROM restaurant_record_photos ph WHERE ph.record_id = r.record_id
                            ORDER BY ph.sort_no LIMIT 1) AS photo_id
                    FROM restaurant_records r WHERE r.record_id = ANY(?::uuid[])
                    """,
                    rs -> {
                        RecordRow record = new RecordRow(rs);
                        records.put(record.recordId(), record);
                    },
                    (Object) recordIds);
        }

        List<PlaceSummaryView> result = new ArrayList<>();
        for (Row row : rows) {
            PlaceRow place = places.get(row.placeId());
            if (place == null) continue;
            RecordRow lead = row.leadRecordId() == null ? null : records.get(row.leadRecordId());
            RecordRow mine = row.mineRecordId() == null ? null : records.get(row.mineRecordId());
            UUID photoId = Stream.of(lead, mine)
                    .filter(Objects::nonNull)
                    .map(RecordRow::photoId)
                    .filter(Objects::nonNull)
                    .findFirst()
                    .orElse(place.fallbackPhotoId());
            result.add(new PlaceSummaryView(
                    place.placeId().toString(),
                    place.name(),
                    place.category(),
                    place.address(),
                    place.latitude(),
                    place.longitude(),
                    row.recordCount() == null ? place.otherCount() : row.recordCount(),
                    photoId == null ? null : PlaceMediaUrls.recordPhoto(photoId),
                    lead == null ? null : lead.view(),
                    mine == null ? null : mine.view(),
                    place.subscribedCount(),
                    place.subscribedTasterId() == null
                            ? null
                            : place.subscribedTasterId().toString(),
                    place.providerCode(),
                    place.providerPlaceId(),
                    place.phone(),
                    place.url(),
                    place.roadAddress(),
                    place.lotAddress(),
                    place.closed()));
        }
        return result;
    }

    /**
     * 내 장소 목록처럼 대표 기록을 따로 정하지 않은 장소들의 목록 줄 재료입니다. 장소마다 보는 사람을 뺀 다른 맛객의 보이는 공개
     * 기록 가운데 서버 추천 순서(TasterAffinity.leadOrder) 첫 기록을 대표로, withMine이면 내 기록도 찾습니다. placeIds 순서를 지킵니다.
     */
    private List<Row> ledRows(
            List<UUID> placeIds, UUID viewerId, String[] hiddenIds, boolean withMine, Set<UUID> subscribed) {
        if (placeIds.isEmpty()) return List.of();
        String[] ids = JdbcArrays.uuidParam(placeIds);
        Sql sql = new Sql()
                .add("WITH ")
                .add(TasterAffinity.prefix(viewerId, subscribed))
                .add(
                        """
                        recs AS (
                            SELECT r.record_id, r.place_id, r.account_id, r.reg_dt FROM restaurant_records r
                            WHERE r.place_id = ANY(?::uuid[]) AND r.visibility = 'PUBLIC'
                              AND r.account_id IS DISTINCT FROM ?::uuid AND NOT (r.account_id = ANY(?::uuid[]))
                        ),
                        authors AS (SELECT DISTINCT account_id FROM recs),
                        """,
                        ids,
                        viewerId,
                        hiddenIds)
                .add(TasterAffinity.affinity(settings, "authors"))
                .add(
                        """
                        ranked AS (
                            SELECT recs.*, a.trusted, a.trust_score, a.match_score, a.subscribed
                            FROM recs JOIN affinity a ON a.account_id = recs.account_id
                        )
                        SELECT ids.place_id,
                               (SELECT k.record_id FROM ranked k WHERE k.place_id = ids.place_id
                                ORDER BY %s LIMIT 1) AS lead_record_id,
                               (SELECT count(*) FROM ranked k WHERE k.place_id = ids.place_id) AS record_count,
                               CASE WHEN ?::boolean THEN (SELECT m.record_id FROM restaurant_records m
                                                          WHERE m.place_id = ids.place_id AND m.account_id = ?::uuid)
                               END AS mine_record_id
                        FROM unnest(?::uuid[]) WITH ORDINALITY AS ids(place_id, position)
                        ORDER BY ids.position
                        """
                                .formatted(TasterAffinity.leadOrder("k")),
                        withMine,
                        viewerId,
                        ids);
        return jdbc.query(
                sql.text(),
                (rs, row) -> new Row(
                        rs.getObject("place_id", UUID.class),
                        rs.getObject("lead_record_id", UUID.class),
                        rs.getObject("mine_record_id", UUID.class),
                        rs.getInt("record_count")),
                sql.args());
    }

    private record PlaceRow(
            UUID placeId,
            String providerCode,
            String providerPlaceId,
            String name,
            String category,
            String address,
            double latitude,
            double longitude,
            String phone,
            String url,
            String roadAddress,
            String lotAddress,
            boolean closed,
            int otherCount,
            UUID fallbackPhotoId,
            int subscribedCount,
            UUID subscribedTasterId) {
        PlaceRow(ResultSet rs, UUID placeId) throws SQLException {
            this(
                    placeId,
                    rs.getString("provider_code"),
                    rs.getString("provider_place_id"),
                    rs.getString("place_name"),
                    rs.getString("category"),
                    rs.getString("address"),
                    rs.getDouble("latitude"),
                    rs.getDouble("longitude"),
                    rs.getString("provider_phone"),
                    rs.getString("provider_url"),
                    rs.getString("road_address"),
                    rs.getString("lot_address"),
                    rs.getObject("closed_at") != null,
                    rs.getInt("other_count"),
                    rs.getObject("fallback_photo_id", UUID.class),
                    rs.getInt("subscribed_count"),
                    rs.getObject("subscribed_taster_id", UUID.class));
        }
    }

    private record RecordRow(
            UUID recordId,
            UUID accountId,
            String authorName,
            String note,
            RecordVisibility visibility,
            OffsetDateTime recordedAt,
            OffsetDateTime editedAt,
            UUID photoId) {
        RecordRow(ResultSet rs) throws SQLException {
            this(
                    rs.getObject("record_id", UUID.class),
                    rs.getObject("account_id", UUID.class),
                    rs.getString("author_name"),
                    rs.getString("reason"),
                    RecordVisibility.valueOf(rs.getString("visibility")),
                    rs.getObject("reg_dt", OffsetDateTime.class),
                    rs.getObject("edited_at", OffsetDateTime.class),
                    rs.getObject("photo_id", UUID.class));
        }

        RecordSummaryView view() {
            return new RecordSummaryView(
                    accountId.toString(),
                    authorName,
                    note,
                    photoId == null ? null : PlaceMediaUrls.recordPhoto(photoId),
                    visibility,
                    recordedAt.toString(),
                    Optional.ofNullable(editedAt).map(OffsetDateTime::toString).orElse(null));
        }
    }
}
