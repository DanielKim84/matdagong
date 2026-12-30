import { useCallback, useEffect, useState } from "react";
import { SEARCH_DEBOUNCE_MS, useCursorList } from "../../hooks/useCursorList";
import { AREA_DEBOUNCE_MS, roundedArea, roundedPosition, useMapPins, withMargin } from "../../hooks/useMapPins";
import {
  discoverPins,
  discoverPlaces,
  type DiscoverPage,
  type DiscoverPins,
  type DiscoverQuery,
} from "../../services/places";
import type { PlaceSummary } from "../../models/place";
import type { GeoBounds } from "../../utils/geo";

/** 발견 목록·핀이 함께 쓰는 거르기(검색어·범위·커서·배율 빼고)입니다. discoverModel.discoverFilterQuery가 만듭니다. */
type DiscoverFilterQuery = Pick<
  DiscoverQuery,
  "scope" | "focus" | "cuisines" | "tags" | "conditions" | "sort" | "position"
>;

const placeIdOf = (place: PlaceSummary) => place.id;

/** 내 위치는 약 100m 단위로만 봅니다(hooks/useMapPins roundedPosition, 걷는 동안 목록을 계속 다시 받지 않음). */
function roundedFilters(filters: DiscoverFilterQuery): DiscoverFilterQuery {
  return { ...filters, position: filters.position ? roundedPosition(filters.position) : null };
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
  area: GeoBounds | null;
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
    /** 조건이 바뀌어 다시 받는 동안의 이전 첫 묶음(지도를 옮기는 동안 "지도에 보이는 곳 N곳" 수가 0으로 비지 않게) */
    previous: list.previous,
    previousItems: list.previousItems,
    totalCount: list.first?.totalCount ?? 0,
    status: list.status,
    hasMore: list.hasMore,
    isLoadingMore: list.isLoadingMore,
    isMoreFailed: list.isMoreFailed,
    loadMore: list.loadMore,
  };
}

/** 받아 둔 핀 범위(outer)가 지금 보이는 범위(inner)를 다 덮는지입니다. 덮으면 지도를 조금 움직여도 핀을 다시 받지 않습니다. */
function covers(outer: GeoBounds, inner: GeoBounds): boolean {
  return (
    outer.south <= inner.south && outer.west <= inner.west && outer.north >= inner.north && outer.east >= inner.east
  );
}

const NO_PINS: DiscoverPins = { pins: [], clusters: [] };

/** 핀 요청: 목록과 같은 거르기에 지도 범위(사방으로 넓힌 범위)와 배율을 더합니다. */
type DiscoverPinsRequest = DiscoverQuery & { area: GeoBounds; zoomLevel: number };

/**
 * 발견 지도 핀과 묶음 마커를 받습니다(장소 모듈 PlaceDiscoverService.pins). 목록과 같은 거르기로 지도 전체 범위를 사방으로 넓혀 받고,
 * 지도를 조금 움직여 받은 범위 안이고 배율이 같으면 다시 받지 않습니다. 장소가 많으면 서버가 배율에 맞춘 칸으로 묶어 보냅니다(어떤
 * 장소도 버리지 않음). 지도를 아직 모르면(area null) 묻지 않습니다. 기다리기·취소·이전 핀 두기는 공용 hooks/useMapPins가 맡습니다:
 * 거르기(검색어·조건·round·avoidKey)를 바꾸면 이전 핀을 두지 않고, 지도만 움직이거나 확대·축소한 동안에는 새 핀이 올 때까지 둡니다.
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
  area: GeoBounds | null;
  zoomLevel: number;
  filters: DiscoverFilterQuery;
  round: number;
  avoidKey: string;
}) {
  const filterRequest = { ...roundedFilters(filters), query: query.trim() };
  const { pins, isFailed, retry } = useMapPins<DiscoverPinsRequest, DiscoverPins>({
    keepKey: JSON.stringify({ filterRequest, round, avoidKey }),
    request: (loaded) => {
      if (!area) return null;
      if (loaded && loaded.zoomLevel === zoomLevel && covers(loaded.area, area)) return loaded;
      return { ...filterRequest, area: roundedArea(withMargin(area)), zoomLevel };
    },
    fetchPins: (request, signal) => discoverPins(accessToken, request, signal),
  });
  return {
    pins: pins ?? NO_PINS,
    /** 지금 범위의 핀 받기가 실패했는지(받아 둔 핀은 그대로 둠) */
    isFailed,
    retry,
  };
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
