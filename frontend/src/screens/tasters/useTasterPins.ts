import { AREA_DEBOUNCE_MS, roundedArea, useMapPins, withMargin } from "../../hooks/useMapPins";
import { getTasterPins } from "../../services/places";
import type { GeoBounds } from "../../utils/geo";

/**
 * 맛객 프로필 "맛집 지도"의 핀과 묶음입니다(서버 PlaceBrowseService.tasterPins). 내 지도 핀(mymap/useMyPins)처럼 지도 범위를 사방으로
 * 넓혀 받고, 지도를 멈출 때마다 다시 묻습니다(공용 hooks/useMapPins). 지도를 아직 모르면(area null) 범위 없이 바로 물어 장소 수와
 * 모든 장소를 감싸는 범위만 먼저 받습니다(화면이 그 범위로 지도를 처음 맞춤). tasterId가 null이면 묻지 않습니다.
 */
export function useTasterPins({
  accessToken,
  tasterId,
  area,
  zoomLevel,
}: {
  accessToken: string;
  tasterId: string | null;
  area: GeoBounds | null;
  zoomLevel: number;
}) {
  const { pins, isFailed, retry } = useMapPins({
    keepKey: tasterId ?? "",
    request: tasterId ? { tasterId, area: area ? roundedArea(withMargin(area)) : null, zoomLevel } : null,
    fetchPins: (request, signal) => getTasterPins(accessToken, request.tasterId, request, signal),
    // 처음(범위 없이)은 바로, 지도를 움직이는 동안은 멈출 때까지 기다렸다가 묻습니다.
    debounceMs: area ? AREA_DEBOUNCE_MS : 0,
  });
  return {
    /** 받은 핀. 아직 못 받았으면 null */
    pins,
    /** 한 번도 못 받고 실패했는지(받은 핀이 있으면 그대로 둠) */
    isFailed: isFailed && !pins,
    retry,
  };
}
