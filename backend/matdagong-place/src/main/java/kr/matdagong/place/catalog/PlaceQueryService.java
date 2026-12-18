package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.profile.AvoidedPlaces;
import kr.matdagong.place.profile.HiddenTasters;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** DB 장소를 검색·조회합니다. 비공개 기록은 조회하는 사람 본인의 것만 담습니다. */
@Service
public class PlaceQueryService {
    private final JdbcTemplate jdbc;
    private final PlaceViewLoader loader;
    private final HiddenTasters hiddenTasters;
    private final AvoidedPlaces avoidedPlaces;

    public PlaceQueryService(
            @PlaceDatabase JdbcTemplate jdbc,
            PlaceViewLoader loader,
            HiddenTasters hiddenTasters,
            AvoidedPlaces avoidedPlaces) {
        this.jdbc = jdbc;
        this.loader = loader;
        this.hiddenTasters = hiddenTasters;
        this.avoidedPlaces = avoidedPlaces;
    }

    /** 검색어로 찾을 때 한 번에 보내는 최대 장소 수(기록 많은 곳부터). 지역과 상관없이 찾으므로 끝없이 보내지 않게 막습니다. */
    static final int SEARCH_LIMIT = 100;
    /** 지도 범위로 보낼 때 최대 장소 수(기록 많은 곳부터). 지도를 넓게 보면 핀이 겹쳐 묶이므로 이 이상은 보내지 않습니다. */
    static final int AREA_LIMIT = 300;

    /**
     * 발견 지도·목록의 장소입니다. 검색어가 있으면 지역과 상관없이 이름 · 분류 · 주소로 찾고(SEARCH_LIMIT), 없으면 지금 보이는 지도
     * 범위(area) 안만 보냅니다(AREA_LIMIT). 둘 다 없으면 비어 있습니다(모든 장소를 한 번에 보내면 장소가 늘수록 응답이 커지므로).
     * 공개 기록이 있거나 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소이고, 목록에는 공개 기록만 담고 신고로 가려진 맛객의
     * 기록은 뺍니다(loader의 PUBLIC_ONLY·hiddenIds). 내 비공개 기록은 상세·내 기록 조회에서만 보여줍니다. 내가 고른 피하고 싶은
     * 조건을 맛객 대부분이 고른 장소는 LIMIT 전에 뺍니다(AvoidedPlaces). 관리자가 폐업으로 표시한 가게도 뺍니다(closed_at).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<PlaceView> search(String query, MapArea area, UUID viewerId) {
        boolean hasQuery = query != null && !query.isBlank();
        if (!hasQuery && area == null) return List.of();
        // 띄어 쓴 단어마다 이름 · 분류 · 주소 중 한 곳에 맞아야 합니다("서울 국밥"). 검색어의 %, _ 는 글자 그대로 찾습니다.
        String[] patterns = LikePatterns.containsEachWord(hasQuery ? query : null);
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
        String[] avoidedIds = avoidedPlaces.idsFor(viewerId, hiddenIds);
        MapArea bounds = hasQuery ? null : area;
        List<UUID> ids = jdbc.query(
                """
                SELECT p.place_id
                FROM restaurant_places p
                WHERE (EXISTS (SELECT 1 FROM restaurant_records r
                               WHERE r.place_id = p.place_id AND r.visibility = 'PUBLIC'
                                 AND NOT (r.account_id = ANY(?::uuid[])))
                       OR EXISTS (SELECT 1 FROM user_place_likes l WHERE l.account_id = ? AND l.place_id = p.place_id)
                       OR EXISTS (SELECT 1 FROM user_place_visits v WHERE v.account_id = ? AND v.place_id = p.place_id)
                       OR EXISTS (SELECT 1 FROM user_place_dislikes d WHERE d.account_id = ? AND d.place_id = p.place_id))
                  AND p.closed_at IS NULL
                  AND NOT (p.place_id = ANY(?::uuid[]))
                  AND NOT EXISTS (SELECT 1 FROM unnest(?::text[]) AS w(pattern)
                                  WHERE NOT (p.place_name ILIKE w.pattern ESCAPE '\\'
                                             OR p.category ILIKE w.pattern ESCAPE '\\'
                                             OR p.address ILIKE w.pattern ESCAPE '\\'))
                  AND (?::double precision IS NULL
                       OR (p.latitude BETWEEN ? AND ? AND p.longitude BETWEEN ? AND ?))
                ORDER BY (SELECT count(*) FROM restaurant_records r
                          WHERE r.place_id = p.place_id AND r.visibility = 'PUBLIC') DESC, p.place_id
                LIMIT ?
                """,
                (rs, row) -> rs.getObject("place_id", UUID.class),
                hiddenIds,
                viewerId,
                viewerId,
                viewerId,
                avoidedIds,
                patterns,
                bounds == null ? null : bounds.south(),
                bounds == null ? null : bounds.south(),
                bounds == null ? null : bounds.north(),
                bounds == null ? null : bounds.west(),
                bounds == null ? null : bounds.east(),
                hasQuery ? SEARCH_LIMIT : AREA_LIMIT);
        return loader.load(ids, viewerId, PlaceViewLoader.RecordScope.PUBLIC_ONLY, hiddenIds);
    }

    /** 주소 경로로 받은 장소 ID로 찾습니다. UUID가 아닌 ID는 없는 장소입니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<PlaceView> findById(String id, UUID viewerId) {
        UUID placeId = PlaceIdentifiers.uuidOrNull(id);
        return placeId == null ? Optional.empty() : findById(placeId, viewerId);
    }

    /**
     * 지도 제공자의 가게 ID(카카오 장소 ID)로 맛다공 장소를 찾습니다. 내 지도 검색이 고른 가게가 이미 맛다공에 있으면 다른 맛객
     * 기록이 보이는 진짜 상세로 열기 위해서입니다(없으면 화면이 카카오 가게 상세 kakao:…로 엶). 담는 기록은 findById와 같습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<PlaceView> findByProvider(String providerCode, String providerPlaceId, UUID viewerId) {
        List<UUID> ids = jdbc.queryForList(
                "SELECT place_id FROM restaurant_places WHERE provider_code = ? AND provider_place_id = ?",
                UUID.class,
                PlaceIdentifiers.providerCode(providerCode),
                providerPlaceId);
        return ids.isEmpty() ? Optional.empty() : findById(ids.get(0), viewerId);
    }

    /**
     * 장소 하나를 공개 기록과 내 기록을 담아 반환합니다(맛집 상세, 기록은 모두 담되 PlaceViewLoader.DETAIL_FULL_RECORDS개를 넘으면
     * 나머지는 메뉴·태그를 빼고 담음). 공개 기록이
     * 없는 곳(남이 하트만 한 곳 등)도 ID를 알면 기본 정보로 열립니다.
     * 공유한 주소로 지인이 열 수 있게 막지 않고, 다른 사람의 나만 보기 기록은 담지 않습니다(2026-12-14 사용자 결정).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<PlaceView> findById(UUID placeId, UUID viewerId) {
        return loader.loadDetail(placeId, viewerId, PlaceViewLoader.RecordScope.PUBLIC_AND_OWN);
    }

    /**
     * 로그인하지 않은 사람이 공유 링크로 연 맛집 상세입니다(PublicPlaceController, docs/planned-features.md 2-3). 조회하는 사람이 없으므로
     * 공개 기록만 담고(PUBLIC_ONLY) 신고로 가려진 맛객의 기록은 모두 뺍니다. 로그인한 상세(findById)와 달리 보이는 공개 기록이 하나도
     * 없으면 비어 있어(404) 하트만 있는 장소나 기록을 나만 보기로 바꾼·지운 장소는 링크로도 열리지 않습니다. 열 때마다 다시 읽으므로
     * 이미 보낸 링크도 그 순간의 공개 여부를 따릅니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<PlaceView> findPublicById(String id) {
        UUID placeId = PlaceIdentifiers.uuidOrNull(id);
        if (placeId == null) return Optional.empty();
        return loader.loadDetail(placeId, null, PlaceViewLoader.RecordScope.PUBLIC_ONLY)
                .filter(view -> !view.tasters().isEmpty());
    }

    /**
     * 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객 한 명의 기록을 다 담아 돌려줍니다(상세에서 그 맛객을 골랐을 때). 로그인한 상세와
     * 같은 범위(공개 기록과 내 기록)만 보이고, 없는 장소·맛객이거나 볼 수 없는 기록이면 비어 있습니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<TasterRecordView> findRecord(String placeId, String tasterId, UUID viewerId) {
        return record(placeId, tasterId, viewerId, PlaceViewLoader.RecordScope.PUBLIC_AND_OWN);
    }

    /** 로그인하지 않은 사람이 공유 링크로 연 상세의 findRecord입니다. 공개 기록만 보입니다(findPublicById와 같은 범위). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<TasterRecordView> findPublicRecord(String placeId, String tasterId) {
        return record(placeId, tasterId, null, PlaceViewLoader.RecordScope.PUBLIC_ONLY);
    }

    private Optional<TasterRecordView> record(
            String placeId, String tasterId, UUID viewerId, PlaceViewLoader.RecordScope scope) {
        UUID place = PlaceIdentifiers.uuidOrNull(placeId);
        UUID taster = PlaceIdentifiers.uuidOrNull(tasterId);
        if (place == null || taster == null) return Optional.empty();
        return loader.loadRecord(place, taster, viewerId, scope);
    }
}
