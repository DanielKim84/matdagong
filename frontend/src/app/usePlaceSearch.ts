import { useEffect, useState } from "react";
import { getPlaces, type MapArea } from "../services/places";
import type { Place, Screen } from "../models/place";
import { errorMessage } from "../utils/errorMessage";

const SEARCH_DEBOUNCE_MS = 250;
/** 지도를 끌다 멈춘 뒤 이만큼 기다렸다가 새 범위의 장소를 받습니다(끄는 동안 요청이 쏟아지지 않게). */
const AREA_DEBOUNCE_MS = 300;
/**
 * 받은 범위를 사방으로 이만큼(범위 폭·높이에 대한 비율) 넓혀 받습니다. 지도를 조금 움직이면 이미 받은 범위 안이라 다시 받지 않고,
 * 화면 끝에 걸친 가게도 미리 받아 둡니다.
 */
const AREA_MARGIN_RATIO = 0.5;

/** 검색어를 지키는 화면입니다. 발견(#home·#map)과, 검색 결과에서 열었다가 돌아오는 맛집 상세입니다. */
const KEEPS_QUERY: ReadonlySet<Screen> = new Set(["home", "map", "place"]);

function withMargin(area: MapArea): MapArea {
  const latMargin = (area.north - area.south) * AREA_MARGIN_RATIO;
  const lngMargin = (area.east - area.west) * AREA_MARGIN_RATIO;
  return {
    south: area.south - latMargin,
    west: area.west - lngMargin,
    north: area.north + latMargin,
    east: area.east + lngMargin,
  };
}

function covers(outer: MapArea, inner: MapArea): boolean {
  return (
    outer.south <= inner.south && outer.west <= inner.west && outer.north >= inner.north && outer.east >= inner.east
  );
}

/**
 * 발견 지도·목록의 장소와 검색어입니다(2026-12-14부터 모든 장소를 한 번에 받지 않음). 검색어가 있으면 지역과 상관없이 찾고,
 * 없으면 발견 지도가 알려 준 보이는 범위(setArea) 안만 받습니다. 지도를 움직여 받은 범위(사방으로 넓혀 받음)를 벗어나면 다시 받고,
 * retry를 부르거나 피하고 싶은 조건(avoidKey, 서버가 그 조건이 있는 곳을 빼고 보냄)이 바뀌면 다시 받습니다. 검색어도 범위도
 * 없으면(발견을 아직 안 염) 받지 않습니다.
 * 검색 결과에서 맛집 상세를 보고 돌아와도 같은 결과를 이어 보도록 검색어를 두고, 다른 탭·화면으로 가면 비웁니다.
 */
export function usePlaceSearch(accessToken: string, screen: Screen, avoidKey: string) {
  const [places, setPlaces] = useState<Place[]>([]);
  // places를 어떤 검색어로 받았는지입니다(아직 못 받았으면 null). 새 검색이 실패하면 places에는 이전 결과가 남으므로,
  // 화면은 이 값이 지금 검색어와 다르면 그 목록을 지금 검색 결과로 보여 주지 않습니다.
  const [placesQuery, setPlacesQuery] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // 지도가 알려 준 보이는 범위와, 실제로 받은 (넓힌) 범위입니다. 보이는 범위가 받은 범위 안이면 다시 받지 않습니다.
  const [area, setArea] = useState<MapArea | null>(null);
  const [loadedArea, setLoadedArea] = useState<MapArea | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  const searched = query.trim();
  // 검색어가 없을 때 받을 범위: 보이는 범위가 이미 받은 범위 안이면 그대로(다시 받지 않음), 벗어나면 넓혀서 새로 받습니다.
  const requestArea = searched || !area ? null : loadedArea && covers(loadedArea, area) ? loadedArea : withMargin(area);

  useEffect(() => {
    if (!searched && !requestArea) return;
    // 입력·지도 이동은 짧게 모아서 보내고, 화면 이동이나 새 검색이 오면 이전 요청을 취소합니다.
    const controller = new AbortController();
    setIsLoading(true);
    const timeout = window.setTimeout(
      () => {
        getPlaces(accessToken, searched, requestArea, controller.signal)
          .then((result) => {
            setPlaces(result);
            setPlacesQuery(searched);
            setLoadedArea(requestArea);
            setError("");
          })
          .catch((cause: unknown) => {
            if (!controller.signal.aborted) setError(errorMessage(cause, "맛집을 불러오지 못했어요."));
          })
          .finally(() => {
            if (!controller.signal.aborted) setIsLoading(false);
          });
      },
      searched ? SEARCH_DEBOUNCE_MS : AREA_DEBOUNCE_MS,
    );
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
    // requestArea는 그릴 때마다 새 객체라 네 값으로 비교합니다(같은 범위면 다시 받지 않음).
  }, [
    searched,
    requestArea?.south,
    requestArea?.west,
    requestArea?.north,
    requestArea?.east,
    retryCount,
    accessToken,
    avoidKey,
  ]);

  useEffect(() => {
    if (!KEEPS_QUERY.has(screen)) setQuery("");
  }, [screen]);

  return {
    places,
    setPlaces,
    placesQuery,
    query,
    setQuery,
    setArea,
    isLoading,
    error,
    retry: () => setRetryCount((current) => current + 1),
  };
}
