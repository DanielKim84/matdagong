import { useCallback, useEffect, useState } from "react";
import { useCursorList } from "../../hooks/useCursorList";
import type { PlaceSummary } from "../../models/place";
import {
  discoverPins,
  discoverPlaces,
  type DiscoverPage,
  type DiscoverPins,
  type DiscoverQuery,
  type MapArea,
} from "../../services/places";

/** 검색어를 치는 동안은 이만큼 멈춘 뒤에 묻습니다(글자마다 요청이 쏟아지지 않게, 맛객 탭 useTasterBrowse와 같은 값). */
const SEARCH_DEBOUNCE_MS = 250;
/** 지도를 끌다 멈춘 뒤 이만큼 기다렸다가 새 범위로 묻습니다(끄는 동안 요청이 쏟아지지 않게). */
export const AREA_DEBOUNCE_MS = 300;
/**
 * 핀은 보이는 지도 범위를 사방으로 이만큼(범위 폭·높이에 대한 비율) 넓혀 받습니다. 지도를 조금 움직이면 이미 받은 범위 안이라 다시
 * 받지 않고, 화면 끝에 걸친 가게도 미리 받아 둡니다.
 */
const PIN_MARGIN_RATIO = 0.5;

/** 발견 목록·핀이 함께 쓰는 거르기(검색어·범위·커서·배율 빼고)입니다. discoverModel.discoverFilterQuery가 만듭니다. */
type DiscoverFilterQuery = Pick<
  DiscoverQuery,
  "scope" | "focus" | "cuisines" | "tags" | "conditions" | "sort" | "position"
>;

const placeIdOf = (place: PlaceSummary) => place.id;

/** 요청 열쇠가 지도를 아주 조금 움직이거나 위치가 몇 미터 바뀔 때마다 달라지지 않도록 좌표를 줄여 둡니다. */
function rounded(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

/** 지도 범위 좌표를 줄여 둡니다(내 지도 핀 screens/mymap/useMyPins도 씀). */
export function roundedArea(area: MapArea): MapArea {
  return {
    south: rounded(area.south, 5),
    west: rounded(area.west, 5),
    north: rounded(area.north, 5),
    east: rounded(area.east, 5),
  };
}

/** 내 위치는 약 100m 단위로만 봅니다(가까운 순·같은 단계 안 거리 정렬에 충분하고, 걷는 동안 목록을 계속 다시 받지 않음). */
function roundedFilters(filters: DiscoverFilterQuery): DiscoverFilterQuery {
  const position = filters.position
    ? { latitude: rounded(filters.position.latitude, 3), longitude: rounded(filters.position.longitude, 3) }
    : null;
  return { ...filters, position };
}

/**
 * 발견 목록·검색 결과를 서버에서 20곳씩 이어 받습니다(장소 모듈 PlaceDiscoverService.list, 2026-12-22 점검 3번). 거르기·정렬은 서버가
 * 하고 화면은 받은 순서대로 그리며, 목록 끝(ListMore)에서 loadMore로 다음 묶음을 붙입니다. "검색 결과 N곳"·"지도에 보이는 곳 N곳"은
 * 서버가 센 totalCount입니다.
 *
 * 늘 area(마커가 2/3 이상 보이는 범위, 지금 보이는 지도) 안만 받고, 검색어가 있으면 그 안에서 찾습니다(2026-12-22 사용자 지시: 검색은
 * 지금 지도에 보이는 곳 안에서만, 지도를 넓게 보면 넓게). 지도를 아직 모르면 묻지 않습니다. round(기록 저장
 * 뒤·다시 불러오기)나 avoidKey(피하고 싶은 조건, 서버가 그 조건이 있는 곳을 뺌)가 바뀌어도 처음 묶음부터 다시 받습니다. 받은 카드의
 * 대표 맛객은 onReceived로 넘겨 맛객 프로필(얼굴·점수 칩)을 받게 합니다.
 */
export function useDiscoverList({
  accessToken,
  query,
  area,
  filters,
  round,
  avoidKey,
  onReceived,
}: {
  accessToken: string;
  query: string;
  area: MapArea | null;
  filters: DiscoverFilterQuery;
  round: number;
  avoidKey: string;
  onReceived: (places: PlaceSummary[]) => void;
}) {
  const searched = query.trim();
  const request: DiscoverQuery | null = area
    ? { ...roundedFilters(filters), query: searched, area: roundedArea(area) }
    : null;
  const requestKey = request ? JSON.stringify(request) : "";
  const fetchPage = useCallback(
    (cursor: string | null, signal?: AbortSignal) =>
      discoverPlaces(accessToken, { ...(JSON.parse(requestKey) as DiscoverQuery), cursor }, signal),
    [accessToken, requestKey],
  );
  const list = useCursorList<PlaceSummary, DiscoverPage>({
    key: requestKey && `${round}|${avoidKey}|${requestKey}`,
    fetchPage,
    idOf: placeIdOf,
    debounceMs: searched ? SEARCH_DEBOUNCE_MS : AREA_DEBOUNCE_MS,
    onReceived,
  });
  return {
    items: list.items,
    /** 지금 조건의 첫 묶음 응답. 아직 못 받았으면 null(전체 수) */
    first: list.first,
    /** 조건이 바뀌어 다시 받는 동안의 이전 첫 묶음(필터 화면 태그 순서가 비지 않게) */
    previous: list.previous,
    previousItems: list.previousItems,
    totalCount: list.first?.totalCount ?? 0,
    isRequested: !!request,
    status: list.status,
    hasMore: list.hasMore,
    isLoadingMore: list.isLoadingMore,
    loadMore: list.loadMore,
    retry: list.retry,
  };
}

/** 핀을 받을 범위: 보이는 범위를 사방으로 PIN_MARGIN_RATIO만큼 넓힙니다(내 지도 핀도 씀). */
export function withMargin(area: MapArea): MapArea {
  const latMargin = (area.north - area.south) * PIN_MARGIN_RATIO;
  const lngMargin = (area.east - area.west) * PIN_MARGIN_RATIO;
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

const NO_PINS: DiscoverPins = { pins: [], clusters: [] };

/**
 * 발견 지도 핀과 묶음 마커를 받습니다(장소 모듈 PlaceDiscoverService.pins). 목록과 같은 거르기로 지도 전체 범위를 사방으로 넓혀 받고,
 * 지도를 조금 움직여 받은 범위 안이고 배율이 같으면 다시 받지 않습니다. 장소가 많으면 서버가 배율에 맞춘 칸으로 묶어 보냅니다(어떤
 * 장소도 버리지 않음). 지도를 아직 모르면(area null) 묻지 않습니다.
 */
export function useDiscoverPins({
  accessToken,
  query,
  area,
  zoomLevel,
  filters,
  round,
  avoidKey,
}: {
  accessToken: string;
  query: string;
  area: MapArea | null;
  zoomLevel: number;
  filters: DiscoverFilterQuery;
  round: number;
  avoidKey: string;
}) {
  const [loaded, setLoaded] = useState<{ key: string; area: MapArea; pins: DiscoverPins } | null>(null);
  const [error, setError] = useState("");
  const filterKey = JSON.stringify({ ...roundedFilters(filters), query: query.trim(), zoomLevel, round, avoidKey });
  const reuse = loaded && loaded.key === filterKey && area && covers(loaded.area, area) ? loaded.area : null;
  const requestArea = reuse ?? (area ? roundedArea(withMargin(area)) : null);
  const requestKey = requestArea ? `${filterKey}|${JSON.stringify(requestArea)}` : "";

  useEffect(() => {
    if (!requestKey || !requestArea) return;
    if (loaded && `${loaded.key}|${JSON.stringify(loaded.area)}` === requestKey) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      discoverPins(
        accessToken,
        { ...(JSON.parse(filterKey) as DiscoverQuery), area: requestArea, zoomLevel },
        controller.signal,
      )
        .then((pins) => {
          setLoaded({ key: filterKey, area: requestArea, pins });
          setError("");
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted)
            setError(cause instanceof Error ? cause.message : "지도를 불러오지 못했어요.");
        });
    }, AREA_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
    // requestKey가 요청 값(거르기·범위·배율)을 모두 담습니다.
  }, [accessToken, requestKey]);

  // 거르기를 바꾸면 이전 핀을 두지 않습니다(다른 조건의 핀이 잠깐 보이지 않게). 지도만 움직였으면 새 핀이 올 때까지 이전 핀을 둡니다.
  const pins =
    loaded && JSON.parse(loaded.key).round === round && sameFilters(loaded.key, filterKey) ? loaded.pins : NO_PINS;
  return { pins, error };
}

/** 배율만 다르면 같은 거르기로 봅니다(확대·축소하는 동안 핀이 사라졌다 나타나지 않게). */
function sameFilters(left: string, right: string): boolean {
  const { zoomLevel: _left, ...leftRest } = JSON.parse(left) as Record<string, unknown>;
  const { zoomLevel: _right, ...rightRest } = JSON.parse(right) as Record<string, unknown>;
  return JSON.stringify(leftRest) === JSON.stringify(rightRest);
}

/**
 * 지도에서 고른 핀 하나의 카드입니다(목록에 아직 없는 곳, 서버 PlaceDiscoverService.list의 placeId). 같은 거르기로 대표 맛객을 정해
 * 받습니다. placeId가 null이면 묻지 않습니다.
 */
export function useDiscoverCard({
  accessToken,
  placeId,
  filters,
  round,
  onReceived,
}: {
  accessToken: string;
  placeId: string | null;
  filters: DiscoverFilterQuery;
  round: number;
  onReceived: (places: PlaceSummary[]) => void;
}): PlaceSummary | undefined {
  const [card, setCard] = useState<{ key: string; place: PlaceSummary | undefined } | null>(null);
  const key = placeId ? JSON.stringify({ ...roundedFilters(filters), placeId, round }) : "";
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    discoverPlaces(accessToken, JSON.parse(key) as DiscoverQuery, controller.signal)
      .then((page) => {
        setCard({ key, place: page.items[0] });
        onReceived(page.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCard({ key, place: undefined });
      });
    return () => controller.abort();
    // onReceived는 맛객 프로필 받기(앱 동작)라 열쇠가 바뀔 때만 부릅니다.
  }, [accessToken, key]);
  return card?.key === key ? card.place : undefined;
}
