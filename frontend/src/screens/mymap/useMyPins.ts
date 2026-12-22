import { useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import { useMyPlaceChanged } from "../../app/myPlaceChanges";
import { getMyPins, type MapArea, type MyMapScopeQuery, type MyPins } from "../../services/places";
import { AREA_DEBOUNCE_MS, roundedArea, withMargin } from "../discover/useDiscoverList";

const NO_PINS: MyPins = { pins: [], clusters: [], visibleCount: 0, bounds: null };

/**
 * 내 지도 핀과 묶음 마커입니다(서버 MyPlaceService.pins, 2026-12-22 점검 7번 전에는 내 장소를 모두 받아 화면에서 묶음). 지도 범위를
 * 사방으로 넓혀 받고, 장소가 많으면 서버가 배율에 맞춘 칸으로 묶어 보냅니다(발견 지도와 같은 MapPinGrid). visibleCount(마커가 2/3 이상
 * 보이는 곳 수)가 범위마다 달라 지도를 멈출 때마다 다시 묻습니다(AREA_DEBOUNCE_MS만큼 기다림). 내 장소가 바뀌면(app/myPlaceChanges)
 * 다시 받습니다. 지도를 아직 모르면(area null) 묻지 않습니다.
 */
export function useMyPins({
  scope,
  area,
  visibleArea,
  zoomLevel,
}: {
  scope: MyMapScopeQuery;
  area: MapArea | null;
  visibleArea: MapArea | null;
  zoomLevel: number;
}) {
  const { accessToken } = useAppData();
  const [loaded, setLoaded] = useState<{ scope: MyMapScopeQuery; pins: MyPins } | null>(null);
  const [status, setStatus] = useState<"loading" | "failed" | "loaded">("loading");
  const [round, setRound] = useState(0);
  const key = area
    ? JSON.stringify({
        scope,
        area: roundedArea(withMargin(area)),
        visibleArea: visibleArea ? roundedArea(visibleArea) : null,
        zoomLevel,
        round,
      })
    : "";

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      const request = JSON.parse(key) as {
        scope: MyMapScopeQuery;
        area: MapArea;
        visibleArea: MapArea | null;
        zoomLevel: number;
      };
      getMyPins(accessToken, request, controller.signal)
        .then((pins) => {
          setLoaded({ scope: request.scope, pins });
          setStatus("loaded");
        })
        .catch(() => {
          // 이미 받은 핀이 있으면 그대로 두고, 처음 받기가 실패한 때만 실패로 둡니다.
          if (!controller.signal.aborted) setStatus((current) => (current === "loaded" ? current : "failed"));
        });
    }, AREA_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [accessToken, key]);

  useMyPlaceChanged(() => setRound((value) => value + 1));

  // 칩을 바꾸면 이전 칩의 핀을 두지 않습니다(다른 갈래 핀이 잠깐 보이지 않게). 지도만 움직였으면 새 핀이 올 때까지 이전 핀을 둡니다.
  const pins = loaded?.scope === scope ? loaded.pins : NO_PINS;
  return {
    pins,
    status,
    /** 지금 칩의 핀을 받았는지(받기 전에는 "이 지역엔 없어요"를 띄우지 않음) */
    isReady: loaded?.scope === scope,
    retry: () => setRound((value) => value + 1),
  };
}
