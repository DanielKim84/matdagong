import { useEffect, useState } from "react";
import { getTasterPins, type MapArea, type TasterPins } from "../../services/places";
import { AREA_DEBOUNCE_MS, roundedArea, withMargin } from "../discover/useDiscoverList";

/**
 * 맛객 프로필 "맛집 지도"의 핀과 묶음입니다(서버 PlaceBrowseService.tasterPins). 내 지도 핀(mymap/useMyPins)처럼 지도 범위를 사방으로
 * 넓혀 받고, 지도를 멈출 때마다(AREA_DEBOUNCE_MS만큼 기다림) 다시 묻습니다. 지도를 아직 모르면(area null) 범위 없이 물어 장소 수와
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
  area: MapArea | null;
  zoomLevel: number;
}) {
  const [loaded, setLoaded] = useState<{ tasterId: string; pins: TasterPins } | null>(null);
  const [isFailed, setIsFailed] = useState(false);
  const [round, setRound] = useState(0);
  const key = tasterId
    ? JSON.stringify({ tasterId, area: area ? roundedArea(withMargin(area)) : null, zoomLevel, round })
    : "";

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const request = JSON.parse(key) as { tasterId: string; area: MapArea | null; zoomLevel: number };
    // 처음(범위 없이)은 바로, 지도를 움직이는 동안은 멈출 때까지 기다렸다가 묻습니다.
    const timeout = window.setTimeout(
      () => {
        getTasterPins(accessToken, request.tasterId, request, controller.signal)
          .then((pins) => {
            setLoaded({ tasterId: request.tasterId, pins });
            setIsFailed(false);
          })
          .catch(() => {
            if (!controller.signal.aborted) setIsFailed(true);
          });
      },
      request.area ? AREA_DEBOUNCE_MS : 0,
    );
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [accessToken, key]);

  const pins = loaded?.tasterId === tasterId ? loaded.pins : null;
  return {
    /** 받은 핀. 아직 못 받았으면 null */
    pins,
    /** 한 번도 못 받고 실패했는지(받은 핀이 있으면 그대로 둠) */
    isFailed: isFailed && !pins,
    retry: () => setRound((value) => value + 1),
  };
}
