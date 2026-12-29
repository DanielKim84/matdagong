/** 지도(MapCanvas)의 보이는 범위를 장소 목록이나 반경에 맞추는 계산입니다. */
import type { FitRequest } from "../models/map";
import { boundsForRadius, type Coordinates, type GeoBounds } from "../utils/geo";

type KakaoMaps = Kakao["maps"];

// 핀(43×53px, 끝이 좌표)이 지도 가장자리에서 잘리지 않게 맞출 때 남기는 여백(px)입니다.
// 위는 핀 높이보다 조금 더, 양옆은 핀 폭의 절반보다 조금 더, 아래는 좌표가 가운데인 묶음 동그라미(42px)의 절반보다 조금 더 둡니다(utils/mapBounds.ts의 2/3 기준과 함께).
const PIN_FIT_PADDING = { top: 64, side: 32, bottom: 28 };

/** 좌표들이 모두 보이게 지도 범위를 맞춥니다. 한 곳뿐이면 넓은 배율 그대로 두지 않고 singlePlaceLevel로 가까이 가져갑니다. */
export function fitMapToPlaces(
  map: MapInstance,
  maps: KakaoMaps,
  places: Coordinates[],
  singlePlaceLevel: number,
): void {
  if (!places.length) return;
  if (places.length === 1) {
    map.setLevel(singlePlaceLevel);
    map.setCenter(new maps.LatLng(places[0].latitude, places[0].longitude));
    return;
  }
  const bounds = new maps.LatLngBounds();
  places.forEach((place) => bounds.extend(new maps.LatLng(place.latitude, place.longitude)));
  map.setBounds(bounds, PIN_FIT_PADDING.top, PIN_FIT_PADDING.side, PIN_FIT_PADDING.bottom, PIN_FIT_PADDING.side);
}

/** center를 가운데 두고 meters 반경이 꼭 차게 지도 범위를 맞춥니다. */
export function fitMapToRadius(map: MapInstance, maps: KakaoMaps, center: Coordinates, meters: number): void {
  const range = boundsForRadius(center, meters);
  const bounds = new maps.LatLngBounds();
  bounds.extend(new maps.LatLng(range.south, range.west));
  bounds.extend(new maps.LatLng(range.north, range.east));
  map.setBounds(bounds);
}

/**
 * 장소를 모두 감싸는 범위(서버가 준 bounds)의 두 모서리로 지도를 맞출 요청을 만듭니다. 한 곳뿐이면(두 모서리가 같은 점) 한 점만 넘겨
 * fitMapToPlaces가 가까운 배율로 보여 주게 합니다(내 지도 "내 장소 모두 보기" · 맛객 프로필 맛집 지도).
 */
export function fitRequestOf(bounds: GeoBounds, requestId: number): FitRequest {
  const corners = [
    { latitude: bounds.south, longitude: bounds.west },
    { latitude: bounds.north, longitude: bounds.east },
  ];
  const isOnePoint = bounds.south === bounds.north && bounds.west === bounds.east;
  return { points: isOnePoint ? corners.slice(0, 1) : corners, requestId };
}
