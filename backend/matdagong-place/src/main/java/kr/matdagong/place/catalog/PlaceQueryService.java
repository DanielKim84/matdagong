package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 맛집 상세(장소 하나와 모든 기록)를 조회합니다. 비공개 기록은 조회하는 사람 본인의 것만 담습니다. 발견 지도·검색 목록은
 * PlaceDiscoverService, 화면별 목록은 PlaceBrowseService가 맡습니다.
 */
@Service
public class PlaceQueryService {
    private final JdbcTemplate jdbc;
    private final PlaceViewLoader loader;

    public PlaceQueryService(@PlaceDatabase JdbcTemplate jdbc, PlaceViewLoader loader) {
        this.jdbc = jdbc;
        this.loader = loader;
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
