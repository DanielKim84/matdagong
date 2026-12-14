package kr.matdagong.place.catalog;

import static kr.matdagong.place.catalog.PlaceModels.*;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.place.PlaceDatabase;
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

    public PlaceQueryService(@PlaceDatabase JdbcTemplate jdbc, PlaceViewLoader loader, HiddenTasters hiddenTasters) {
        this.jdbc = jdbc;
        this.loader = loader;
        this.hiddenTasters = hiddenTasters;
    }

    /**
     * 공개 기록이 있거나 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소를 반환합니다. 기록이 없는 가볼 곳·다녀온 곳·별로였던
     * 곳(기록할 곳에서 빠른 저장 가게를 "별로였어요"로 정리한 경우 등)은 남긴 사람 본인의 목록에만 나옵니다(화면의 별로였던 곳은
     * 이 목록에서 장소를 찾음). 어느 조건으로 나오든 목록에는 공개 기록만 담고 신고로 가려진 맛객의 기록은 빼며(loader의
     * PUBLIC_ONLY·hiddenIds), 내 비공개 기록은 상세·내 기록 조회에서만 보여줍니다.
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<PlaceView> findAll(String query, UUID viewerId) {
        // 띄어 쓴 단어마다 이름 · 분류 · 주소 중 한 곳에 맞아야 합니다("서울 국밥"). 검색어의 %, _ 는 글자 그대로 찾습니다.
        String[] patterns = LikePatterns.containsEachWord(query);
        String[] hiddenIds = hiddenTasters.idsExcept(viewerId);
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
                  AND NOT EXISTS (SELECT 1 FROM unnest(?::text[]) AS w(pattern)
                                  WHERE NOT (p.place_name ILIKE w.pattern ESCAPE '\\'
                                             OR p.category ILIKE w.pattern ESCAPE '\\'
                                             OR p.address ILIKE w.pattern ESCAPE '\\'))
                ORDER BY p.place_id
                """,
                (rs, row) -> rs.getObject("place_id", UUID.class),
                hiddenIds,
                viewerId,
                viewerId,
                viewerId,
                patterns);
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
     * 장소 하나를 공개 기록과 내 기록을 담아 반환합니다. 공개 기록이 없는 곳(남이 하트만 한 곳 등)도 ID를 알면 기본 정보로 열립니다.
     * 공유한 주소로 지인이 열 수 있게 막지 않고, 다른 사람의 나만 보기 기록은 담지 않습니다(2026-12-14 사용자 결정).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public Optional<PlaceView> findById(UUID placeId, UUID viewerId) {
        return loader.load(List.of(placeId), viewerId, PlaceViewLoader.RecordScope.PUBLIC_AND_OWN).stream()
                .findFirst();
    }
}
