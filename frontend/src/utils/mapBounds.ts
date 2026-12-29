import { boundsForRadius, type Coordinates, type GeoBounds } from "./geo";

/** 지도 마커와 아래 장소 목록이 같은 지도 영역을 계산하도록 Kakao 경계를 그대로 씁니다. */
export function mapBoundsOf(bounds: MapBounds): GeoBounds {
  const southWest = bounds.getSouthWest();
  const northEast = bounds.getNorthEast();
  return {
    south: southWest.getLat(),
    west: southWest.getLng(),
    north: northEast.getLat(),
    east: northEast.getLng(),
  };
}

// 핀 마커 크기(app.css의 .map-category-marker·.taster-map-marker, 43×53px). 핀 끝이 장소 좌표입니다.
const MARKER_WIDTH_PX = 43;
const MARKER_HEIGHT_PX = 53;
/** 마커가 이만큼 이상 지도 안에 보여야 "지도에 보이는 곳"으로 셉니다. */
const VISIBLE_MARKER_RATIO = 2 / 3;

/**
 * 지도 경계를 마커가 2/3 이상 보이는 범위로 줄입니다(발견·내 지도의 "지도에 보이는 곳" 목록·수).
 * 핀은 좌표 위로 솟으므로 위쪽은 마커 높이의 2/3, 양옆은 마커 폭의 1/6만큼 안쪽으로 당깁니다.
 * 지도 크기(px)를 모르면 경계를 그대로 씁니다. 지도 핀 자체는 원래 경계로 그립니다.
 */
export function markerVisibleBounds(bounds: GeoBounds, size: { width: number; height: number } | null): GeoBounds {
  if (!size?.width || !size.height) return bounds;
  const latPerPx = (bounds.north - bounds.south) / size.height;
  const lngPerPx = (bounds.east - bounds.west) / size.width;
  const side = MARKER_WIDTH_PX * (VISIBLE_MARKER_RATIO - 0.5) * lngPerPx;
  return {
    south: bounds.south,
    north: bounds.north - MARKER_HEIGHT_PX * VISIBLE_MARKER_RATIO * latPerPx,
    west: bounds.west + side,
    east: bounds.east - side,
  };
}

// 카카오 지도 배율(level)의 범위입니다. 한 단계마다 보이는 폭·높이가 두 배가 됩니다.
const MIN_MAP_LEVEL = 1;
const MAX_MAP_LEVEL = 14;
// 카카오 setBounds가 여백을 따로 주지 않으면 네 가장자리에 남기는 기본 여백(px)입니다.
const DEFAULT_FIT_PADDING_PX = 32;

/**
 * 내 위치를 가운데 두고 meters 반경에 지도를 맞추면(components/mapFit fitMapToRadius → 카카오 setBounds) 보이게 될 지도 범위를 미리
 * 계산합니다. 필터의 "내 위치에서 보기"에서 거리를 고른 동안 "N곳 보기"를 적용한 뒤 목록의 수와 같게 세려고 씁니다(2026-12-28).
 * 카카오 지도는 배율이 단계라서 반경이 딱 들어가는 가장 가까운 단계로 맞춥니다: 지금 보이는 범위(current.area)와 배율에서 한 단계에
 * 두 배씩 넓혀(좁혀) 반경의 가로·세로가 가장자리 기본 여백(32px)을 뺀 지도 안에 모두 들어가는 첫 단계를 찾고, 그 단계의 폭·높이를 내 위치 둘레에 둡니다. 지도 맞추는
 * 방법을 바꾸면(여백·가운데 보정) 여기도 함께 맞춥니다.
 */
export function areaAfterRadiusFit(
  current: { area: GeoBounds; zoomLevel: number },
  center: Coordinates,
  meters: number,
  /** 지도 크기(px). 모르면 여백 없이 계산합니다. */
  size: { width: number; height: number } | null,
): GeoBounds {
  const range = boundsForRadius(center, meters);
  const latSpan = current.area.north - current.area.south;
  const lngSpan = current.area.east - current.area.west;
  // 여백을 뺀 만큼만 쓸 수 있으므로, 지도 전체 폭·높이에서 쓸 수 있는 비율로 나눕니다.
  const usable = (px: number | undefined) =>
    px && px > 2 * DEFAULT_FIT_PADDING_PX ? (px - 2 * DEFAULT_FIT_PADDING_PX) / px : 1;
  const needed = Math.max(
    (range.north - range.south) / (latSpan * usable(size?.height)),
    (range.east - range.west) / (lngSpan * usable(size?.width)),
  );
  const level = Math.min(
    MAX_MAP_LEVEL,
    Math.max(MIN_MAP_LEVEL, current.zoomLevel + Math.ceil(Math.log2(needed) - 1e-9)),
  );
  const factor = 2 ** (level - current.zoomLevel);
  return {
    south: center.latitude - (latSpan * factor) / 2,
    north: center.latitude + (latSpan * factor) / 2,
    west: center.longitude - (lngSpan * factor) / 2,
    east: center.longitude + (lngSpan * factor) / 2,
  };
}

/** 좌표가 범위 안인지입니다. 범위를 아직 모르면(null) 모든 장소를 안에 있는 것으로 봅니다. */
export function isInBounds(place: Coordinates, bounds: GeoBounds | null): boolean {
  return (
    !bounds ||
    (place.latitude >= bounds.south &&
      place.latitude <= bounds.north &&
      place.longitude >= bounds.west &&
      place.longitude <= bounds.east)
  );
}
