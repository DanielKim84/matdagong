package kr.matdagong.place.catalog;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 가게 기본정보(restaurant_places)를 제공처 장소 ID 기준으로 하나만 두고 저장합니다. 기록 저장과 가볼 곳 저장이 함께 씁니다.
 * 가게 행은 여러 맛객의 기록이 함께 참조합니다. 카카오에서 직접 확인한 값일 때만 최신 기본정보로 갱신하고,
 * 확인하지 못한 요청 값은 새 가게일 때만 저장합니다. 분류는 제공처가 준 글자 그대로 넣고 처음 값을 유지합니다(화면이 줄여 보여 줌).
 * 다공 관리자가 가게 제보로 고친 가게(admin_edited_at)는 카카오 값으로도 덮어쓰지 않습니다(PlaceReportModeration).
 * 갱신하지 않을 때도 같은 값으로 UPDATE하는 것은 충돌 시 RETURNING으로 기존 place_id를 받기 위해서입니다.
 */
public final class PlaceUpserts {
    /** 카카오에서 확인한 값으로 갱신하되, 관리자가 고친 가게에서는 관리자 값을 지키는 칸입니다. */
    private static final List<String> VERIFIED_COLUMNS =
            List.of("place_name", "address", "latitude", "longitude", "provider_phone", "road_address", "lot_address");

    private PlaceUpserts() {}

    public static UUID upsert(
            JdbcTemplate jdbc, String providerCode, String providerPlaceId, String category, PlaceInfo placeInfo) {
        String onConflict = placeInfo.verified()
                ? VERIFIED_COLUMNS.stream()
                                .map(column ->
                                        "%1$s = CASE WHEN restaurant_places.admin_edited_at IS NULL THEN EXCLUDED.%1$s"
                                                        .formatted(column)
                                                + " ELSE restaurant_places.%s END".formatted(column))
                                .collect(Collectors.joining(", "))
                        + ", provider_url = EXCLUDED.provider_url, upd_dt = now()\n"
                : "provider_code = restaurant_places.provider_code\n";
        return jdbc.queryForObject(
                """
                INSERT INTO restaurant_places (
                    place_id, provider_code, provider_place_id, place_name, category, address,
                    latitude, longitude, provider_phone, provider_url, road_address, lot_address
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (provider_code, provider_place_id) DO UPDATE SET
                """
                        + onConflict + """
                RETURNING place_id
                """,
                UUID.class,
                UUID.randomUUID(),
                PlaceIdentifiers.providerCode(providerCode),
                providerPlaceId,
                placeInfo.placeName(),
                category,
                placeInfo.address(),
                placeInfo.latitude(),
                placeInfo.longitude(),
                placeInfo.phone(),
                placeInfo.url(),
                placeInfo.roadAddress(),
                placeInfo.lotAddress());
    }
}
