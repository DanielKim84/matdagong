import { useAppData } from "../../app/AppData";
import { useMyPlaceChanged } from "../../app/myPlaceChanges";
import { roundedArea, useMapPins, withMargin } from "../../hooks/useMapPins";
import { getMyPins, type MyMapScopeQuery, type MyPins } from "../../services/places";
import type { GeoBounds } from "../../utils/geo";

const NO_PINS: MyPins = { pins: [], clusters: [], visibleCount: 0, bounds: null };

/**
 * 내 지도 핀과 묶음 마커입니다(서버 MyPlaceService.pins). 지도 범위를 사방으로 넓혀 받고, 장소가 많으면 서버가 배율에 맞춘 칸으로 묶어
 * 보냅니다(발견 지도와 같은 MapPinGrid). visibleCount(마커가 2/3 이상 보이는 곳 수)가 범위마다 달라 지도를 멈출 때마다 다시 묻습니다.
 * 내 장소가 바뀌면(app/myPlaceChanges) 다시 받습니다. 지도를 아직 모르면(area null) 묻지 않습니다. 기다리기·취소·이전 핀 두기는 공용
 * hooks/useMapPins가 맡습니다(칩을 바꾸면 이전 칩의 핀을 두지 않음).
 */
export function useMyPins({
  scope,
  area,
  visibleArea,
  zoomLevel,
}: {
  scope: MyMapScopeQuery;
  /** 핀을 받을 지도 전체 범위 */
  area: GeoBounds | null;
  /** 마커가 2/3 이상 보이는 범위(지도 안 수 visibleCount를 세는 범위) */
  visibleArea: GeoBounds | null;
  zoomLevel: number;
}) {
  const { accessToken } = useAppData();
  const { pins, isFailed, retry } = useMapPins({
    keepKey: scope,
    request: area
      ? {
          scope,
          area: roundedArea(withMargin(area)),
          visibleArea: visibleArea ? roundedArea(visibleArea) : null,
          zoomLevel,
        }
      : null,
    fetchPins: (request, signal) => getMyPins(accessToken, request, signal),
  });
  useMyPlaceChanged(retry);

  return {
    pins: pins ?? NO_PINS,
    /** 지금 칩의 핀을 받았는지(받기 전에는 "이 지역엔 없어요"를 띄우지 않음) */
    isReady: pins !== null,
    /** 지금 범위의 핀 받기가 실패했는지(받아 둔 핀은 그대로 둠) */
    isFailed,
    retry,
  };
}
