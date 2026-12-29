import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import MapCanvas from "../../components/MapCanvas";
import { EmptyState, NotificationButton, TopBar, type EmptyStateProps } from "../../components/ui";
import { useLocationPermission } from "../../hooks/useLocationPermission";
import { MY_LOCATION_RADIUS_METERS } from "../../hooks/useMapPositionCamera";
import { useRegionName } from "../../hooks/useRegionName";
import { findRegionCenter, regionAt } from "../../services/kakao";
import type { CenterRequest, MapFocus, MapMarker, MapMe, RadiusView } from "../../models/map";
import type { PlaceSummary } from "../../models/place";
import { discoverCount, type MapArea } from "../../services/places";
import { retryLaterMessage } from "../../utils/errorMessage";
import type { Coordinates } from "../../utils/geo";
import { clearMapReturn, prepareMapReturn, readMapReturn } from "../../utils/mapCamera";
import DiscoverPlaceList from "./DiscoverPlaceList";
import DiscoverSearchPanel from "./DiscoverSearchPanel";
import DiscoverStoreResults from "./DiscoverStoreResults";
import FilterScreen from "./FilterScreen";
import LocationDeniedCard from "./LocationDeniedCard";
import { LoadingOverlay } from "../../components/LoadingMark";
import MarkerGuideSheet from "./MarkerGuideSheet";
import RegionScreen, { type RegionPick } from "./RegionScreen";
import SortToggle from "./SortToggle";
import {
  DEFAULT_FILTERS,
  FILTER_TAG_GROUPS,
  detailFilterCount,
  discoverFilterQuery,
  isInBounds,
  filterConditionsOf,
  normalizeDiscoverFilters,
  withFocus,
  type DiscoverFilters,
  type SortOrder,
  type ViewRadius,
  type VisibleBounds,
} from "./discoverModel";
import { loadStoredState, saveStoredState } from "./discoverStorage";
import { areaAfterRadiusFit, mapBoundsOf, markerVisibleBounds } from "./mapBounds";
import { roundedArea, useDiscoverCard, useDiscoverList, useDiscoverPins } from "./useDiscoverList";
import { useListSheet } from "./useListSheet";

/** 조건을 바꿔 목록을 새로 받는 데 이보다(ms) 오래 걸리면 화면 한가운데에 불러오는 중 표시를 띄웁니다(지도를 멈춘 뒤 기다리는 시간 포함). */
const SLOW_RELOAD_MS = 800;

/**
 * 발견 탭(보드 06-01 지도 카드형): 로고·지역 · 검색창 · 큰 제목 · 조건 칩(추천순 · 분야 · 구독 여부) 아래에 둥근 지도 카드를 두고,
 * 그 아래에 "지도에 보이는 곳 N곳"과 맛집 목록이 조금 보입니다. 화면은 스크롤하지 않고, 목록을 위로 끌어올리면(또는 "모두 보기") 위쪽 바
 * 아래까지 올라와 추천순 | 가까운 순과 함께 20곳씩 이어 봅니다(useListSheet, 2026-12-23 사용자 결정. 그전엔 다섯 곳 뒤 "모두 보기"로
 * 지도 목록 화면 06-02를 따로 열었음). 지도 카드 왼쪽 위 "마커 안내"로 마커 뜻을 봅니다.
 * 검색 중이면 지도 없이 검색 결과 목록(보드 05-01)을 보여 주고, "지도 보기"를 누르면 결과를 지도로 봅니다. 필터는 검색 결과에도 걸립니다.
 * 마커를 누르면 그 맛집을 지도 바로 아래에 보여 주고, 같은 마커를 한 번 더 누르거나 목록을 누르면 맛집 상세로 갑니다.
 * 새 맛집을 찾는 곳이라 다른 맛객(구독·구독 안 한)의 기록만 보여 주고, 내 기록·하트한 곳은 내 지도 탭에서 봅니다.
 *
 * 거르기·정렬·대표 맛객은 서버가 합니다(2026-12-22 점검 3번, 장소 모듈 PlaceDiscoverService). 목록은 마커가 2/3 이상 보이는 범위(검색 중이면
 * 그 범위 안에서 검색어로)로 20곳씩 이어 받고(useDiscoverList), 지도 핀은 지도 전체 범위와 배율로 따로 받습니다(useDiscoverPins, 많으면 서버가 묶음).
 */
export default function DiscoverScreen() {
  const app = useAppData();
  const [mapReturn] = useState(() => readMapReturn("discover"));
  useEffect(() => clearMapReturn("discover"), []);
  const [stored] = useState(loadStoredState);
  const [filters, setFilters] = useState<DiscoverFilters>(stored.filters);
  const [sort, setSort] = useState<SortOrder>(stored.sort);
  const [device, setDevice] = useState<Coordinates | null>(null);
  // 목록에 쓸 범위(마커가 2/3 이상 보이는 곳)와 핀에 쓸 지도 전체 범위·배율입니다. 지도가 멈출 때마다 알려 옵니다.
  const [bounds, setBounds] = useState<VisibleBounds | null>(null);
  const [mapView, setMapView] = useState<{ area: MapArea; zoomLevel: number } | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(mapReturn?.placeId ?? null);
  // 내 위치를 가운데 두고 걸어서 갈 만한 반경(MY_LOCATION_RADIUS_METERS, 500m)으로 지도를 맞추는 요청입니다. "내 위치로 보기"마다 번호를 바꿉니다.
  const [radiusView, setRadiusView] = useState<RadiusView | null>({ meters: MY_LOCATION_RADIUS_METERS, requestId: 1 });
  const nextRadiusRequestId = useRef(1);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isMarkerGuideOpen, setIsMarkerGuideOpen] = useState(false);
  // 검색 결과 아래 "맛객 기록 없는 가게"(카카오 음식점·카페)를 펼친 검색어입니다. 지금 검색어와 같을 때만 펼쳐 보입니다.
  const [storeSearchQuery, setStoreSearchQuery] = useState(stored.storeSearchQuery);
  // 검색 결과를 지도로 보는 중인지(보드 05-01 "지도 보기"). 검색 결과 지도에서 상세로 갔다 돌아오면 지도로 다시 엽니다.
  const [isSearchMapView, setIsSearchMapView] = useState(() => !!mapReturn && !!app.query.trim());
  // 지역 선택(showRegion)은 주소 검색을 기다리므로, 여러 번 누르면 마지막 요청만 지도에 반영합니다.
  const regionRequest = useRef(0);
  const [isRegionOpen, setIsRegionOpen] = useState(false);
  // 지역 선택(보드 05-02)으로 고른 지역 가운데로 지도를 옮기는 요청입니다.
  const [centerRequest, setCenterRequest] = useState<CenterRequest | null>(null);
  // 위치 권한이 꺼져 있으면 위쪽에 안내(보드 18-01)를 둡니다. 직접 지역을 골랐거나 상세에서 돌아온 지도에는 다시 띄우지 않습니다.
  const locationPermission = useLocationPermission();
  const isLocationDenied = locationPermission === "denied" && !device && !centerRequest && !mapReturn;
  const mapCard = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLElement>(null);
  const query = app.query.trim();
  const isSearching = !!query;
  // 필터(구독 여부·분야·종류·태그·매장 이용)는 검색 결과에도 그대로 적용합니다(2026-12-28: 보드 05-01에 맞추며 검색 중에는 빠졌던 것을 되살림).
  const filterQuery = useMemo(() => discoverFilterQuery(filters, sort, device), [filters, sort, device]);
  // 피하고 싶은 조건(내 프로필)이 바뀌면 서버가 빼는 곳이 달라지므로 다시 받습니다.
  const avoidKey = app.myProfile?.excludedTags.join(",") ?? "";
  const { requestTasters } = app.actions;
  // 받은 카드의 대표 맛객 프로필(이름·점수 칩)을 받습니다(app/useTasterProfiles, 이미 받은 맛객은 다시 묻지 않음).
  const requestLeads = useCallback(
    (places: PlaceSummary[]) => requestTasters(places.flatMap((place) => (place.lead ? [place.lead.tasterId] : []))),
    [requestTasters],
  );
  const showsMap = !isSearching || isSearchMapView;
  const list = useDiscoverList({
    accessToken: app.accessToken,
    query,
    area: bounds,
    filters: filterQuery,
    round: app.discoverRound,
    avoidKey,
    onReceived: requestLeads,
  });
  const { pins } = useDiscoverPins({
    accessToken: app.accessToken,
    query,
    // 검색 결과를 목록으로 볼 때는 지도를 숨기므로 핀을 받지 않습니다.
    area: showsMap ? (mapView?.area ?? null) : null,
    zoomLevel: mapView?.zoomLevel ?? 0,
    filters: filterQuery,
    round: app.discoverRound,
    avoidKey,
  });
  // 지도를 옮겨 새 범위를 받는 동안(또는 그 요청이 실패했을 때)은 이전 범위의 목록을 그대로 둡니다. 검색은 이전 검색어의 결과를 이번
  // 결과처럼 보여 주지 않습니다.
  const isStaleList = !isSearching && list.status !== "loaded";
  // 가볼 곳·별로였던 곳은 서버가 발견에서 빼고 보냅니다. 하트를 누르기 전에 받아 둔 묶음에 남은 곳만 바로 숨깁니다(다음에 받을 때부터는
  // 서버가 뺌, 전체 수도 그때 맞춰짐).
  const { likedPlaceIds, dislikedPlaceIds } = app;
  const markedIds = useMemo(() => new Set([...likedPlaceIds, ...dislikedPlaceIds]), [likedPlaceIds, dislikedPlaceIds]);
  const receivedItems = isStaleList && !list.items.length ? list.previousItems : list.items;
  const listItems = useMemo(
    () => receivedItems.filter((place) => !markedIds.has(place.id)),
    [receivedItems, markedIds],
  );
  const listPage = list.first ?? (isSearching ? null : list.previous);
  const totalCount = listPage?.totalCount ?? 0;
  // 필터의 취향 태그 묶음(여행·나들이·뷰·분위기·누구와·언제)은 관리자 "태그 관리"에서 정한 순서(태그 사전 sort_order) 그대로 늘 같게 보여 줍니다
  // (2026-12-22 사용자 결정, 그전엔 지금 지도 범위에서 많이 기록된 순이었음).
  const tagSections = useMemo(
    () =>
      FILTER_TAG_GROUPS.map((group) => ({
        group,
        tags: app.tasteTags.filter((tag) => tag.tagGroup === group && !tag.hidden).map((tag) => tag.name),
      })).filter((section) => section.tags.length > 0),
    [app.tasteTags],
  );
  // 필터 화면이 고르는 동안 아래 버튼에 보여 줄 "N곳"입니다: 목록과 같은 범위(지금 지도에 보이는 곳)·검색어에서 그 조건에 맞는 수를
  // 서버에 묻습니다(PlaceDiscoverService.count). 지도를 아직 모르면 묻지 않습니다. "내 위치에서 보기" 거리를 고른 동안에는 적용하면
  // 보이게 될 범위(areaAfterRadiusFit, 목록처럼 마커가 2/3 이상 보이는 곳만)로 세어, 적용한 뒤 목록의 "N곳"과 같게 합니다.
  const { accessToken } = app;
  const countMatches = useCallback(
    (draft: DiscoverFilters, radius: ViewRadius | null, signal: AbortSignal) => {
      const card = mapCard.current;
      const size = card ? { width: card.clientWidth, height: card.clientHeight } : null;
      const area =
        radius && device && mapView
          ? markerVisibleBounds(areaAfterRadiusFit(mapView, device, radius, size), size)
          : bounds;
      return area
        ? discoverCount(
            accessToken,
            { ...discoverFilterQuery(draft, sort, device), query, area: roundedArea(area) },
            signal,
          )
        : Promise.resolve(null);
    },
    [accessToken, bounds, mapView, sort, device, query],
  );
  // 지도 핀은 서버가 고른 얼굴·종류 그대로 그립니다(구독한 맛객 → 믿고 가는 맛객 → 최신, 장소 모듈 TasterAffinity.faceOrder).
  const markers = useMemo(
    () =>
      pins.pins
        .filter((pin) => !markedIds.has(pin.id))
        .map(
          (pin): MapMarker => ({
            id: pin.id,
            name: pin.name,
            latitude: pin.latitude,
            longitude: pin.longitude,
            kind: pin.kind === "SUBSCRIBED" ? "subscribed" : "other",
            trusted: pin.trusted,
            face: pin.tasterId
              ? { name: pin.tasterName ?? "맛객", avatar: pin.avatar ?? "", avatarVariant: pin.avatarVariant }
              : undefined,
          }),
        ),
    [pins, markedIds],
  );
  // 제목·지역 버튼의 동네는 지금 지도 가운데 기준입니다(지도를 옮기면 따라 바뀜). 지도가 아직 없으면 내 위치로 찾습니다.
  const mapCenter = bounds
    ? { latitude: (bounds.south + bounds.north) / 2, longitude: (bounds.west + bounds.east) / 2 }
    : device;
  const region = useRegionName(mapCenter);
  // 지역 선택을 열 때만 지금 지도 가운데의 시/도를 찾아 미리 골라 둡니다(보드 05-02).
  const [centerSido, setCenterSido] = useState("");
  const centerKey = mapCenter ? `${mapCenter.latitude.toFixed(3)},${mapCenter.longitude.toFixed(3)}` : "";
  useEffect(() => {
    if (!isRegionOpen || !centerKey) return;
    const [latitude, longitude] = centerKey.split(",").map(Number);
    let active = true;
    void regionAt({ latitude, longitude }).then((found) => {
      if (active) setCenterSido(found.sido);
    });
    return () => {
      active = false;
    };
  }, [isRegionOpen, centerKey]);
  // 지도에서 고른 곳이 아직 받은 목록에 없으면(목록 뒤 묶음이나 지도 범위 밖) 그 한 곳의 카드만 서버에 묻습니다.
  const listedFocus = focusedId ? listItems.find((place) => place.id === focusedId) : undefined;
  const fetchedFocus = useDiscoverCard({
    accessToken: app.accessToken,
    placeId: focusedId && !listedFocus ? focusedId : null,
    filters: filterQuery,
    round: app.discoverRound,
    onReceived: requestLeads,
  });
  const focusedPlace = listedFocus ?? fetchedFocus;
  const focusedPin = focusedId ? pins.pins.find((pin) => pin.id === focusedId) : undefined;
  const focusTarget = focusedPlace ?? focusedPin;
  const focused: MapFocus | null = useMemo(
    () =>
      focusTarget ? { id: focusTarget.id, latitude: focusTarget.latitude, longitude: focusTarget.longitude } : null,
    [focusTarget?.id, focusTarget?.latitude, focusTarget?.longitude],
  );

  useEffect(() => saveStoredState({ filters, sort, storeSearchQuery }), [filters, sort, storeSearchQuery]);
  // 검색어를 바꾸거나 지우면 펼친 "맛객 기록 없는 가게"를 접습니다(같은 단어로 다시 찾아도 접힌 줄부터).
  useEffect(() => {
    if (storeSearchQuery && query !== storeSearchQuery) setStoreSearchQuery("");
  }, [query, storeSearchQuery]);

  // 탭 저장소에 태그 사전이 바뀌기 전 이름이 남아 있으면, 사전을 받은 뒤 필터 묶음에 지금 있는 이름만 남깁니다.
  useEffect(() => {
    if (!app.tasteTags.length) return;
    setFilters((current) => normalizeDiscoverFilters(current, app.tasteTags));
  }, [app.tasteTags]);

  // 검색을 끝내면(검색어를 비우면) 다음 검색은 다시 목록(보드 05-01)부터 보여 줍니다.
  useEffect(() => {
    if (!isSearching) setIsSearchMapView(false);
  }, [isSearching]);

  // 지도 위 내 위치는 내 기본 캐릭터(프로필의 캐릭터 번호)로 보여 줍니다.
  const me: MapMe | undefined = app.myProfile
    ? { name: app.myProfile.nickname, variant: app.myProfile.avatarVariant }
    : undefined;

  const hasFilterChanges = filters.scope !== "ALL" || filters.focus !== "ALL" || detailFilterCount(filters) > 0;
  // 저장해 둔 "가까운 순"이 내 위치 없이 되살아나면 서버가 추천순으로 줄 세우므로(discoverFilterQuery) 칩도 추천순으로 보입니다.
  const shownSort: SortOrder = device ? sort : "priority";
  // 새 검색이 실패하면 이전 검색 결과를 이번 결과처럼 보여 주지 않고 오류 화면을 보여 줍니다.
  const isFailed = list.status === "failed" && (isSearching || !listItems.length);

  function selectFromMap(placeId: string) {
    // 이미 고른 핀을 다시 누르면 상세로, 처음 누르면 카드로 보여 줍니다.
    if (focusedId === placeId) {
      prepareMapReturn("discover", placeId);
      go("place", placeId);
      return;
    }
    setFocusedId(placeId);
  }
  function openPlace(place: { id: string }) {
    // 지도가 보일 때만 돌아올 지도 자리를 기억합니다. 검색 결과 목록에서 열었으면 돌아와도 같은 목록(검색어 유지)을 보여 줍니다.
    if (showsMap) prepareMapReturn("discover", place.id);
    go("place", place.id);
  }
  /**
   * 목록 줄: 처음 누르면 지도를 그 가게로 옮겨 보여 주고(목록을 올려 둔 상태면 내려서 지도가 보이게), 한 번 더 누르면 상세로 갑니다
   * (마커와 같은 규칙).
   */
  function selectFromList(place: PlaceSummary) {
    if (focusedId === place.id && listSheet.state === "peek") {
      openPlace(place);
      return;
    }
    setFocusedId(place.id);
    listSheet.setState("peek");
  }
  function changeBounds(next: MapBounds, isFocusMove: boolean, isUserMove: boolean, zoomLevel: number) {
    // 지도 핀은 지도 전체 범위·배율로, 아래 목록·수는 마커가 2/3 이상 보이는 곳만(가장자리에 꼭지만 걸친 마커는 빼기) 서버에 묻습니다.
    const card = mapCard.current;
    // 검색 결과를 목록으로 볼 때는 지도 카드를 숨겨(크기 0) 카카오 지도가 점 하나만 한 범위를 알려 옵니다. 검색은 지금 보이는 지도
    // 범위 안에서 찾으므로(2026-12-22 사용자 지시) 숨기기 전에 보던 범위를 그대로 씁니다.
    if (card && (card.clientWidth === 0 || card.clientHeight === 0)) return;
    const area = mapBoundsOf(next);
    setMapView({ area, zoomLevel });
    const visible = markerVisibleBounds(area, card ? { width: card.clientWidth, height: card.clientHeight } : null);
    setBounds(visible);
    // 고른 마커로 지도가 따라간 경우는 선택을 유지하고, 사용자가 지도를 직접 움직이면 낡은 선택을 풉니다.
    if (isFocusMove) return;
    if (isUserMove || (focused && !isInBounds(focused, visible))) setFocusedId(null);
  }
  /** 내 위치로 보기: 내 위치를 가운데 두고 걸어서 갈 만한 반경으로 지도를 다시 맞춥니다(지역 선택 화면의 첫 줄). */
  function showMyArea() {
    // 내 위치를 모르면(권한 꺼짐) 지도가 옮겨지지 않으므로 화면을 닫지 않고 위치를 켜는 곳을 알려 줍니다.
    if (!device) {
      explainLocationSetting();
      return;
    }
    setIsRegionOpen(false);
    setFocusedId(null);
    setRadiusView((current) => ({
      meters: current?.meters ?? MY_LOCATION_RADIUS_METERS,
      requestId: ++nextRadiusRequestId.current,
    }));
  }
  /** 지역 선택: 고른 시/도·구/군의 가운데를 카카오 주소 검색으로 찾아 그 배율로 지도를 옮깁니다. 못 찾으면 알리고 화면을 그대로 둡니다. */
  async function showRegion(pick: RegionPick) {
    const requestId = ++regionRequest.current;
    const center = await findRegionCenter(pick.query).catch(() => null);
    if (requestId !== regionRequest.current) return;
    if (!center) {
      app.actions.notify({
        kind: "error",
        title: "지역을 찾지 못했어요",
        message: `‘${pick.label}’ 위치를 찾지 못했어요. 다른 지역을 골라 주세요.`,
      });
      return;
    }
    setIsRegionOpen(false);
    setFocusedId(null);
    setCenterRequest((current) => ({ center, level: pick.level, requestId: (current?.requestId ?? 0) + 1 }));
  }
  /** 위치 켜기: 한 번 거부한 권한은 브라우저가 다시 묻지 않으므로 설정에서 켜는 곳을 알려 줍니다. 켜면 지도가 바로 내 위치를 잡습니다. */
  function explainLocationSetting() {
    app.actions.notify({
      kind: "info",
      title: "위치 권한을 켜 주세요",
      icon: "locate",
      message:
        "브라우저 주소창 왼쪽의 자물쇠(휴대폰은 설정 › 앱 › 위치)에서 위치를 허용해 주세요. 허용하면 바로 내 위치로 옮겨요.",
    });
  }
  /**
   * 검색 결과 목록 ↔ 지도. 검색은 지금 보이는 지도 범위 안에서만 찾으므로(2026-12-22 사용자 지시) 지도를 결과 쪽으로 옮기지 않고 보던
   * 자리 그대로 보여 줍니다. 지도를 움직이거나 넓히면 그 범위로 다시 찾습니다.
   */
  function changeSearchMapView(next: boolean) {
    setIsSearchMapView(next);
  }
  function changeFilters(next: DiscoverFilters) {
    setFilters(next);
    setFocusedId(null);
  }

  // 목록 대신 보여 줄 오류·빈 화면입니다.
  let fallback: EmptyStateProps | null = null;
  if (isFailed) {
    fallback = {
      tone: "error",
      title: "맛집을 불러오지 못했어요",
      message: retryLaterMessage("맛집을 불러오지 못했어요."),
      action: { label: "다시 불러오기", onClick: app.actions.retry },
    };
  } else if (list.status === "loaded" && !listItems.length) {
    fallback = query
      ? hasFilterChanges
        ? {
            // 검색 결과에도 필터가 걸리므로, 필터 때문에 비었을 수 있으면 조건을 푸는 길을 먼저 줍니다.
            icon: "search",
            title: `‘${query}’ 검색 결과가 없어요`,
            message: "지금 지도에 보이는 곳에서 고른 조건에 맞는 곳을 찾았어요. 조건을 줄이거나 지도를 넓혀 보세요.",
            action: { label: "조건 초기화", onClick: () => changeFilters(DEFAULT_FILTERS) },
          }
        : {
            icon: "search",
            title: `‘${query}’ 검색 결과가 없어요`,
            message: "지금 지도에 보이는 곳에서 찾았어요. 지도를 넓히거나 맛집 이름·음식 종류로 다시 찾아보세요.",
            action: { label: "검색어 지우기", onClick: () => app.setQuery("") },
          }
      : hasFilterChanges
        ? {
            icon: "filter",
            title: "조건에 맞는 맛집이 없어요",
            message: "필터를 줄이면 더 많은 곳을 볼 수 있어요.",
            action: { label: "조건 초기화", onClick: () => changeFilters(DEFAULT_FILTERS) },
          }
        : {
            icon: "pin",
            // 발견은 다른 맛객의 기록만 보여 주므로(내 기록은 내 지도), 내 기록을 남기라는 대신 맛객을 둘러보게 합니다.
            title: "아직 맛객 기록이 없어요",
            message: "다른 맛객이 맛집을 기록하면 여기에 보여요.",
            action: { label: "맛객 둘러보기", onClick: () => go("tasters") },
          };
  }
  const fallbackView = fallback && <EmptyState {...fallback} className="r-discover-empty" />;
  // 지도와 함께 목록을 보여 줄 때(빈 화면·오류가 아닐 때)는 목록을 위로 끌어올리는 판으로 둡니다.
  const isSheet = showsMap && !fallback;
  const listSheet = useListSheet({ enabled: isSheet, root: screen, anchor: mapCard });
  const isSheetUp = listSheet.state === "expanded";
  // 불러오는 중 표시는 사용자가 조건(구독 여부 · 분야 · 필터 · 정렬 · 검색어)을 바꿔 목록을 새로 받는 일이 오래 걸릴 때만 화면 한가운데에
  // 띄웁니다. 지도를 옮기거나 마커를 눌러(지도가 그 가게로 옮겨짐) 범위만 바뀐 때는 띄우지 않습니다: 그때마다 뜨면 앱이 느려 보이고,
  // 이전 목록이 그대로 보이다 조용히 바뀌면 되기 때문입니다(2026-12-23 사용자 의견). 처음 받을 때는 목록 자리에 뼈대가 보입니다.
  const conditionKey = JSON.stringify([
    query,
    filterQuery.scope,
    filterQuery.focus,
    filterQuery.cuisines,
    filterQuery.tags,
    filterQuery.conditions,
    filterQuery.sort,
  ]);
  const [settledConditionKey, setSettledConditionKey] = useState(conditionKey);
  useEffect(() => {
    if (list.status !== "loading") setSettledConditionKey(conditionKey);
  }, [list.status, conditionKey]);
  const isReloading = list.status === "loading" && listItems.length > 0 && conditionKey !== settledConditionKey;
  const [isSlowReload, setIsSlowReload] = useState(false);
  useEffect(() => {
    if (!isReloading) {
      setIsSlowReload(false);
      return;
    }
    const timer = window.setTimeout(() => setIsSlowReload(true), SLOW_RELOAD_MS);
    return () => window.clearTimeout(timer);
  }, [isReloading]);
  const reloadingView = isSlowReload && <LoadingOverlay label="맛집을 찾고 있어요" />;
  // 발견 검색은 맛객이 기록한 곳만 찾으므로, 검색 결과 목록 끝(결과가 없으면 빈 화면 아래)에 "맛객 기록 없는 가게도 찾아보기"를 두고,
  // 누르면 그 자리에 카카오 가게를 이어 붙입니다(DiscoverStoreResults). 지도로 볼 때와 불러오는 중·오류일 때는 두지 않습니다.
  // 결과를 20곳씩 이어 받으므로 결과 끝(더 받을 곳이 없을 때)에만 둡니다. 그래야 위에 나온 맛객 추천 가게를 모두 알고 뺄 수 있습니다.
  const isStoreSearchOpen = !!query && storeSearchQuery === query;
  const showsStoreSearch =
    !!query && list.status === "loaded" && !list.hasMore && fallback?.tone !== "error" && (!showsMap || !!fallback);

  return (
    <main className={`r-screen r-discover ${isSheet ? "has-sheet" : ""}`} ref={screen} style={listSheet.rootStyle}>
      <TopBar
        title="맛다공 발견"
        isBrand
        right={
          <>
            <button
              type="button"
              className="r-region-button"
              onClick={() => setIsRegionOpen(true)}
              aria-label="지역 선택"
            >
              {/* 위치를 쓸 수 없을 때는 보드 18-01처럼 핀 없이 동네 이름만 둡니다. */}
              {!isLocationDenied && <Icon name="pin" filled />}
              {region || "내 주변"}
              <Icon name="chevron-down" />
            </button>
            {/* 알림 종은 피드와 같은 버튼입니다(안 읽은 알림이 있으면 점). 보드 05에는 없지만 발견에서도 새 알림을 알 수 있게 되살렸습니다(2026-12-28). */}
            <NotificationButton />
          </>
        }
      />

      <DiscoverSearchPanel
        region={region}
        filters={filters}
        resultCount={isSearching && list.status === "loaded" ? list.totalCount : null}
        hasRefreshFailed={list.status === "failed" && !isSearching && listItems.length > 0}
        onRetry={app.actions.retry}
        sort={shownSort}
        canSortByDistance={!!device}
        onSortChange={setSort}
        isMapView={isSearchMapView}
        onMapViewChange={changeSearchMapView}
        onFiltersChange={changeFilters}
        onFocusChange={(focus) => changeFilters(withFocus(filters, focus, app.tasteTags))}
        onFilterOpen={() => setIsFilterOpen(true)}
        notice={
          isLocationDenied && (
            <LocationDeniedCard onEnable={explainLocationSetting} onPickRegion={() => setIsRegionOpen(true)} />
          )
        }
      />

      {/* 검색 결과 목록으로 볼 때도 지도를 숨기기만 해 지도 위치·내 위치를 그대로 둡니다. */}
      <div className="r-map-card" ref={mapCard} hidden={!showsMap}>
        <MapCanvas
          cameraKey="discover"
          restoreCamera={!!mapReturn}
          markers={markers}
          clusters={pins.clusters}
          focused={focused}
          radiusView={radiusView}
          centerRequest={centerRequest}
          me={me}
          onPositionChange={setDevice}
          onManualLocate={() => setFocusedId(null)}
          onBoundsChange={changeBounds}
          onSelect={selectFromMap}
        />
        {/* 마커 안내 시트: 지도를 보면서 바로 열 수 있게 지도 카드 위에 둡니다(2026-12-23 사용자 결정, 그전엔 지도 목록 화면 ⓘ). */}
        <button type="button" className="r-map-card__guide" onClick={() => setIsMarkerGuideOpen(true)}>
          <Icon name="info" />
          마커 안내
        </button>
      </div>

      {isSheet ? (
        <section
          className={`r-discover__list r-discover-sheet is-${listSheet.state} ${listSheet.isReady ? "is-ready" : ""}`}
          aria-label="지도에 보이는 맛집"
          ref={listSheet.sheet}
          {...listSheet.handlers}
        >
          <div className="r-discover-sheet__head" ref={listSheet.head}>
            <span className="r-discover-sheet__grip" aria-hidden="true" />
            <div className="r-discover-sheet__title">
              <h3>
                지도에 보이는 곳 <b>{totalCount}곳</b>
              </h3>
              <button type="button" className="r-text-button" onClick={listSheet.toggle} aria-expanded={isSheetUp}>
                {isSheetUp ? "접기" : "모두 보기"}
                <Icon name="chevron-down" />
              </button>
            </div>
            {isSheetUp && <SortToggle sort={shownSort} canSortByDistance={!!device} onSortChange={setSort} />}
          </div>
          <div className="r-discover-sheet__body" ref={listSheet.body}>
            <DiscoverPlaceList
              places={
                focusedPlace ? [focusedPlace, ...listItems.filter((place) => place.id !== focusedPlace.id)] : listItems
              }
              device={device}
              isLoading={list.status === "loading"}
              // 내려 둔 동안은 보이는 몇 곳이면 되므로, 올렸을 때만 목록 끝에서 다음 20곳을 이어 받습니다.
              paging={isSheetUp ? list : undefined}
              focusedId={focusedId}
              onOpen={selectFromList}
            />
          </div>
        </section>
      ) : (
        <section className="r-discover__list" aria-label={showsMap ? "지도에 보이는 맛집" : "검색 결과"}>
          {fallbackView ?? (
            <DiscoverPlaceList
              places={listItems}
              device={device}
              isLoading={list.status === "loading"}
              paging={list}
              onOpen={openPlace}
            />
          )}
          {showsStoreSearch && isStoreSearchOpen && bounds && (
            <DiscoverStoreResults
              query={query}
              area={bounds}
              device={device}
              shownPlaces={listItems}
              onOpenPlace={openPlace}
            />
          )}
          {showsStoreSearch && !isStoreSearchOpen && (
            <button type="button" className="r-discover__store-search" onClick={() => setStoreSearchQuery(query)}>
              <span>찾는 가게가 없나요?</span>
              <b>
                맛객 기록 없는 가게도 찾아보기
                <Icon name="chevron" />
              </b>
            </button>
          )}
        </section>
      )}

      {reloadingView}
      {isMarkerGuideOpen && <MarkerGuideSheet me={me} onClose={() => setIsMarkerGuideOpen(false)} />}
      {isRegionOpen && (
        <RegionScreen
          currentSido={centerSido}
          onPick={(pick) => void showRegion(pick)}
          onMyArea={showMyArea}
          onClose={() => setIsRegionOpen(false)}
        />
      )}
      {isFilterOpen && (
        <FilterScreen
          initial={filters}
          tasteTags={app.tasteTags}
          tagSections={tagSections}
          conditionOptions={filterConditionsOf(app.tasteTags)}
          countMatches={countMatches}
          hasPosition={!!device}
          onApply={(next, radius) => {
            changeFilters(next);
            setIsFilterOpen(false);
            // "내 위치에서 보기" 거리를 골랐으면 내 위치를 가운데 두고 그 거리로 지도를 맞춥니다. 그 뒤 "내 위치로 보기"도 이 거리를 씁니다.
            if (radius) {
              setFocusedId(null);
              setRadiusView({ meters: radius, requestId: ++nextRadiusRequestId.current });
            }
          }}
          onClose={() => setIsFilterOpen(false)}
        />
      )}
    </main>
  );
}
