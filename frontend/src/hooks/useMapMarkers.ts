import { useEffect, useRef } from "react";
import { createClusterMarker, createPlaceMarker } from "../components/mapMarkers";
import type { MapCluster, MapMarker } from "../models/map";

// 묶음 마커를 누르면 그 자리로 이만큼(카카오 level, 작을수록 가까움) 확대하되, 이 배율보다 더 가까이는 가지 않습니다.
const CLUSTER_ZOOM_STEP = 2;
const CLUSTER_ZOOM_CLOSEST_LEVEL = 4;
// 고른 마커는 겹친 다른 마커 위에 보이게 올립니다(나머지는 0).
const FOCUSED_MARKER_Z_INDEX = 10;
// 핀 그림의 뾰족한 끝이 좌표에 오게 하는 세로 기준입니다(1이면 그림 맨 아래, 그림자만큼 조금 더 내림).
const PIN_Y_ANCHOR = 1.08;

/**
 * 지도 위의 맛집·묶음 마커를 그리며, 카드 선택에 맞춰 강조합니다. 핀과 묶음은 서버가 배율에 맞춰 나눠 보낸 그대로 그립니다(발견
 * PlaceDiscoverService.pins · 내 지도 MyPlaceService.pins, 장소 모듈 MapPinGrid).
 */
export function useMapMarkers({
  map,
  maps,
  markers,
  clusters,
  onSelect,
  focusedPlaceId,
  zoomLevel,
  isReady,
}: {
  map: MapInstance | null;
  maps: Kakao["maps"] | undefined;
  markers: MapMarker[];
  clusters: MapCluster[];
  onSelect: (placeId: string) => void;
  focusedPlaceId: string | null;
  zoomLevel: number;
  isReady: boolean;
}): void {
  const drawn = useRef(new Map<string, { button: HTMLElement; overlay: MapOverlay }>());
  const selectCallback = useRef(onSelect);
  const focusedRef = useRef(focusedPlaceId);
  selectCallback.current = onSelect;
  focusedRef.current = focusedPlaceId;

  useEffect(() => {
    if (!isReady || !map || !maps) return;
    const overlays: MapOverlay[] = [];
    clusters.forEach((group) => {
      const center = new maps.LatLng(group.latitude, group.longitude);
      const button = createClusterMarker(group.count);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        map.setCenter(center);
        map.setLevel(Math.max(CLUSTER_ZOOM_CLOSEST_LEVEL, zoomLevel - CLUSTER_ZOOM_STEP), { animate: true });
      });
      overlays.push(new maps.CustomOverlay({ map, position: center, content: button, yAnchor: 0.5 }));
    });

    markers.forEach((marker) => {
      const button = createPlaceMarker(marker);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        selectCallback.current(marker.id);
      });
      const overlay = new maps.CustomOverlay({
        map,
        position: new maps.LatLng(marker.latitude, marker.longitude),
        content: button,
        yAnchor: PIN_Y_ANCHOR,
      });
      overlays.push(overlay);
      drawn.current.set(marker.id, { button, overlay });
      if (marker.id === focusedRef.current) {
        button.classList.add("is-focused");
        overlay.setZIndex(FOCUSED_MARKER_Z_INDEX);
      }
    });

    return () => {
      overlays.forEach((overlay) => overlay.setMap(null));
      drawn.current.clear();
    };
  }, [isReady, map, maps, markers, clusters, zoomLevel]);

  useEffect(() => {
    drawn.current.forEach(({ button, overlay }, placeId) => {
      const isFocused = placeId === focusedPlaceId;
      button.classList.toggle("is-focused", isFocused);
      overlay.setZIndex(isFocused ? FOCUSED_MARKER_Z_INDEX : 0);
    });
  }, [focusedPlaceId]);
}
