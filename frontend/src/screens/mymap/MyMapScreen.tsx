import { useEffect, useMemo, useRef, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import GroupIcon from "../../components/GroupIcon";
import Icon from "../../components/Icon";
import MapCanvas from "../../components/MapCanvas";
import MapListSheet from "../../components/MapListSheet";
import { fitRequestOf } from "../../components/mapFit";
import RetryNote from "../../components/RetryNote";
import RecordMenuButton from "../../components/RecordMenuButton";
import { EmptyState } from "../../components/ui";
import MarkerGuideSheet from "../../components/MarkerGuideSheet";
import { useKeptState } from "../../hooks/useKeptState";
import { useListSheet } from "../../hooks/useListSheet";
import { roundedPosition } from "../../hooks/useMapPins";
import { useMapPlaceSelect } from "../../hooks/useMapPlaceSelect";
import { useMyPlaceCounts } from "../../hooks/useMyPlaceCounts";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import type { MyPlaceCounts, MyPlaceListKind } from "../../services/places";
import { mapMeOf, type FitRequest, type MapMarker, type SortOrder } from "../../models/map";
import {
  MY_PLACE_CATEGORY_ICONS,
  MY_PLACE_CATEGORY_LABELS,
  MY_PLACES_EMPTY_TITLE,
  MY_PLACES_LOAD_FAILED_TITLE,
  categoryOfServer,
  type MyPlaceCategory,
} from "../../models/myPlace";
import type { Coordinates, GeoBounds } from "../../utils/geo";
import { clearMapReturn, readMapReturn } from "../../utils/mapCamera";
import { isInBounds, mapBoundsOf, markerVisibleBounds } from "../../utils/mapBounds";
import MyMapPlaceList from "./MyMapPlaceList";
import MyPlacesScreen from "./MyPlacesScreen";
import {
  MY_MAP_SCOPES,
  MY_MAP_SORT_OPTIONS,
  MY_PLACE_CATEGORY_TONES,
  markerKindOf,
  openCategoryList,
  serverScopeOf,
  type MyMapScope,
} from "./myMapModel";
import { useMyPins } from "./useMyPins";

/** 갈래별 수(서버 MyPlaceService.counts)입니다. 다녀온 곳 갈래는 나 탭 "기록할 곳"과 같은 수입니다. */
function categoryCount(counts: MyPlaceCounts | null, category: MyPlaceCategory): number {
  if (!counts) return 0;
  if (category === "record") return counts.record;
  return category === "visited" ? counts.toRecord : counts.wish;
}

/** 범위 칩마다 아래 목록 판이 서버에 묻는 목록 종류입니다(다녀온 곳 갈래의 목록 이름은 TO_RECORD). */
const LIST_KINDS: Record<MyMapScope, MyPlaceListKind> = {
  all: "ALL",
  wish: "WISH",
  visited: "TO_RECORD",
  record: "RECORD",
};

/**
 * 내 지도 탭(#mymap, 보드 06-03): 나와 관련된 맛집만 보는 지도입니다. 내 기록, 다녀온 곳, 가볼 곳을 마커로 나눠 보여 줍니다.
 * 큰 제목과 기록하기 버튼 · 범위 칩 아래 둥근 지도 카드(왼쪽 위 "마커 안내"), 그 아래 가볼 곳·다녀온 곳·내 기록 수(누르면 내 맛집
 * 모음의 그 칩)가 이어지고, 그 아래에 발견과 같은 "위로 끌어올리는 목록 판"(useListSheet)이 지도에 보이는 내 장소를 보여 줍니다
 * (2026-12-24 사용자 결정: 보드 06-03을 맞추며 빠졌던 목록을 되살림, 보드의 "전체 장소 보기 N곳" 줄은 판 머리의 "장소 검색" 버튼으로
 * 옮김. 장소 검색 화면은 보드 06-04: 내 장소 전부와 카카오맵처럼 지역과 상관없는 가게 검색).
 * 판을 올리면 "내 기록 먼저 | 가까운순"으로 순서를 바꿉니다(2026-12-28: 보드 적용 전에 있던 정렬을 되살림).
 * 마커나 목록 줄을 누르면 그 맛집을 목록 맨 위에 연한 코랄로 보여 주고, 한 번 더 누르면 맛집 상세로 갑니다(발견과 같은 규칙).
 * 핀·묶음·지도 안 수·"내 장소 모두 보기" 범위는 서버가 정하고(MyPlaceService.pins, useMyPins), 세 칸 수는 MyPlaceService.counts,
 * 목록은 지도 범위 안만 20곳씩(MyPlaceService.list area), 고른 곳의 카드는 그 장소 한 줄(placeId)로 받습니다.
 */
export default function MyMapScreen() {
  const app = useAppData();
  const [mapReturn] = useState(() => readMapReturn("mymap"));
  useEffect(() => clearMapReturn("mymap"), []);
  const [scope, setScope] = useState<MyMapScope>("all");
  const [device, setDevice] = useState<Coordinates | null>(null);
  // 지금 지도 범위(핀 요청)와 마커가 2/3 이상 보이는 범위(지도 안 수)·배율입니다. 이 지역에 내 장소가 없으면 "내 장소 모두 보기"를 띄웁니다.
  const [mapView, setMapView] = useState<{ area: GeoBounds; visibleArea: GeoBounds; zoomLevel: number } | null>(null);
  const bounds = mapView?.visibleArea ?? null;
  const [focusedId, setFocusedId] = useState<string | null>(mapReturn?.placeId ?? null);
  // 목록 판의 정렬(내 기록 먼저 · 가까운순). 내 위치를 모르면 가까운순을 고를 수 없어 늘 내 기록 먼저입니다.
  const [sort, setSort] = useState<SortOrder>("priority");
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  // 장소 검색에서 가게 상세를 다녀오면 검색 화면이 열린 채로 돌아옵니다(검색어·결과는 MyPlacesScreen이 남김, hooks/useKeptState).
  const [isPlacesOpen, setIsPlacesOpen] = useKeptState("mymap.placesOpen", false);
  const mapCard = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLElement>(null);
  const statsRow = useRef<HTMLUListElement>(null);
  // 지금 보는 지역에 내 장소가 없을 때 "내 장소 모두 보기"로 지도를 내 장소 전체에 맞춥니다(맛객 프로필 맛집 지도와 같은 fitRequest).
  const [fitMine, setFitMine] = useState<FitRequest | null>(null);
  // 지도를 못 불러오면 지도 범위를 알 수 없어 목록도 받지 못하므로, 목록 판 대신 안내를 둡니다(지도 안에 "다시 불러오기").
  const [isMapFailed, setIsMapFailed] = useState(false);

  // 세 칸 수(별로였던 곳은 빠짐)와 지도 핀입니다. 나 탭 · 기록할 곳과 같은 서버 갈래입니다.
  const { counts, status: countsStatus, retry: retryCounts } = useMyPlaceCounts();
  const myPins = useMyPins({
    scope: serverScopeOf(scope),
    area: mapView?.area ?? null,
    visibleArea: mapView?.visibleArea ?? null,
    zoomLevel: mapView?.zoomLevel ?? 0,
  });
  const { pins } = myPins;
  const myProfile = app.myProfile;
  // 지도 마커는 마커 배열이 바뀔 때마다 다시 그려지므로, 받은 핀·내 프로필이 바뀔 때만 새 배열을 만듭니다.
  // 마커 모양은 갈래대로(내 기록 내 얼굴 핀 · 다녀온 곳 발바닥 · 가볼 곳 하트)입니다.
  const markers = useMemo(() => {
    const face = {
      name: myProfile?.nickname ?? "나",
      avatar: myProfile?.profileImgUrl ?? "",
      avatarVariant: myProfile?.avatarVariant ?? 1,
    };
    return pins.pins.map((pin): MapMarker => {
      const kind = markerKindOf(categoryOfServer(pin.category));
      return {
        id: pin.id,
        name: pin.name,
        latitude: pin.latitude,
        longitude: pin.longitude,
        kind,
        face: kind === "own" ? face : undefined,
        isPrivate: pin.privateRecord,
      };
    });
  }, [pins, myProfile]);
  // 고른 곳의 카드는 그 장소 한 줄을 서버에 묻고(내 장소가 바뀌면 그 줄도 다시 받음), 받기 전에는 핀 좌표로 지도만 옮깁니다.
  const card = useMyPlaceList(focusedId ? { kind: "ALL", placeId: focusedId } : null);
  const cardItem = focusedId ? card.items.find((item) => item.place.id === focusedId) : undefined;
  const focusedPin = focusedId ? pins.pins.find((pin) => pin.id === focusedId) : undefined;
  const focusedPlace = cardItem?.place;
  const focusedPoint = focusedPlace ?? focusedPin ?? null;
  const areaCount = pins.visibleCount;
  // 아래 목록 판: 지도에 보이는 범위(핀의 지도 안 수와 같은 범위)의 내 장소를 고른 갈래대로 받습니다. 지도를 옮겨 다시 받는 동안에는
  // 앞 범위의 목록을 그대로 두어 목록이 비었다 차지 않게 합니다.
  // 가까운순이면 내 위치를 함께 보내 서버가 거리순으로 줄 세웁니다. 위치는 약 100m 단위로만 봐 걷는 동안 목록을 계속 다시 받지 않습니다
  // (발견 목록과 같은 기준, hooks/useMapPins roundedPosition).
  const near = useMemo(() => (sort === "distance" && device ? roundedPosition(device) : null), [sort, device]);
  const list = useMyPlaceList(bounds ? { kind: LIST_KINDS[scope], area: bounds, near } : null);
  const isListLoading = !bounds || list.status === "loading";
  const isListFailed = list.status === "failed";
  // 받는 중이거나 못 받았으면 앞 범위의 목록을 그대로 둡니다.
  const listed = list.status === "loaded" ? list.items : list.previousItems;
  const listItems = cardItem ? [cardItem, ...listed.filter((item) => item.place.id !== cardItem.place.id)] : listed;
  const totalCount = counts ? counts.wish + counts.toRecord + counts.record : 0;

  const me = mapMeOf(app.myProfile);
  // 가볼 곳 · 다녀온 곳 · 내 기록 수(지도 범위와 상관없이 전체). 누르면 그 갈래 목록(openCategoryList)으로 갑니다.
  const stats = (["wish", "visited", "record"] as const).map((category) => ({
    category,
    label: MY_PLACE_CATEGORY_LABELS[category],
    count: categoryCount(counts, category),
    icon: MY_PLACE_CATEGORY_ICONS[category],
  }));

  function changeBounds(next: MapBounds, isFocusMove: boolean, isUserMove: boolean, zoomLevel: number) {
    // 고른 마커로 지도가 따라간 경우는 선택을 유지합니다. 지도 범위 안 수는 마커가 2/3 이상 보이는 곳만 셉니다(서버가 셈).
    const element = mapCard.current;
    const area = mapBoundsOf(next);
    const visible = markerVisibleBounds(
      area,
      element ? { width: element.clientWidth, height: element.clientHeight } : null,
    );
    setMapView({ area, visibleArea: visible, zoomLevel });
    if (isFocusMove) return;
    if (isUserMove || (focusedPoint && !isInBounds(focusedPoint, visible))) setFocusedId(null);
  }
  function changeScope(next: MyMapScope) {
    setScope(next);
    setFocusedId(null);
  }
  function fitAllMine() {
    // 서버가 고른 갈래 모든 장소를 감싸는 범위를 줍니다(MyPins.bounds). 두 모서리가 보이게 맞추고, 한 곳뿐이면 그곳을 가까이 봅니다.
    const all = pins.bounds;
    if (all) setFitMine((current) => fitRequestOf(all, (current?.requestId ?? 0) + 1));
  }

  // 세 칸 수를 받아야 빈 화면인지 알 수 있습니다(내 맛집 모음 CollectionsScreen과 같은 서버 수).
  const isLoadFailed = countsStatus === "failed" && !counts;
  const isEmpty = !!counts && !totalCount;
  // 고른 갈래(가볼 곳 등)에만 장소가 없으면 "모두 보기"로 맞출 곳이 없으므로 버튼 없이 알립니다.
  const isScopeEmpty = !!totalCount && scope !== "all" && !categoryCount(counts, scope);
  // 내 장소가 하나라도 있으면 목록을 위로 끌어올리는 판으로 둡니다. 올린 판은 범위 칩 아래에서 시작해, 올린 채로도 갈래를 바꿀 수 있습니다.
  const isSheet = !isLoadFailed && !isEmpty && !isMapFailed;
  const listSheet = useListSheet({ enabled: isSheet, root: screen, anchor: statsRow, topBar: ".r-mymap__scopes" });
  const isSheetUp = listSheet.state === "expanded";
  // 마커·목록 줄은 처음 누르면 고르고 한 번 더 누르면 상세로 갑니다(발견과 같은 규칙).
  const { openPlace, selectFromMap, selectFromList } = useMapPlaceSelect({
    mapKey: "mymap",
    focusedId,
    onFocus: setFocusedId,
    listSheet,
  });

  return (
    <main
      className={`r-screen r-discover r-mymap ${isSheet ? "has-sheet" : ""}`}
      ref={screen}
      style={listSheet.rootStyle}
    >
      <header className="r-mymap__head">
        <div>
          <h1>내 지도</h1>
          <p>
            내가 가보고 싶은 곳과 다녀온 곳을
            <br />
            지도에서 관리해요.
          </p>
        </div>
        <RecordMenuButton />
      </header>

      <div className="r-chips r-chips--list r-mymap__scopes" role="toolbar" aria-label="내 지도 범위">
        {MY_MAP_SCOPES.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`r-chip ${scope === option.value ? "is-on" : ""}`}
            aria-pressed={scope === option.value}
            onClick={() => changeScope(option.value)}
          >
            {/* 갈래 칩 아이콘은 색 원 없이 갈래 색 그림만 둡니다(mymap.css, 그림·색은 갈래 상수 그대로). */}
            {option.value !== "all" && (
              <GroupIcon
                look={{ icon: MY_PLACE_CATEGORY_ICONS[option.value], tone: MY_PLACE_CATEGORY_TONES[option.value] }}
              />
            )}
            {option.label}
          </button>
        ))}
      </div>

      <div className="r-map-card" ref={mapCard}>
        <MapCanvas
          cameraKey="mymap"
          restoreCamera={!!mapReturn}
          markers={markers}
          clusters={pins.clusters}
          focused={focusedPoint}
          fitRequest={fitMine}
          me={me}
          onPositionChange={setDevice}
          onManualLocate={() => setFocusedId(null)}
          onLoadFailedChange={setIsMapFailed}
          onBoundsChange={changeBounds}
          onSelect={selectFromMap}
        />
        {/* 마커 안내 시트: 발견 지도와 같은 자리(지도 카드 왼쪽 위)의 알약으로 엽니다(2026-12-23 사용자 결정, 그전엔 장소 검색 화면 ⓘ). */}
        <button type="button" className="r-map-card__guide" onClick={() => setIsGuideOpen(true)}>
          <Icon name="info" />
          마커 안내
        </button>
        {/* 마커 받기만 실패했을 때의 작은 안내입니다(받아 둔 마커와 목록은 그대로 둠, 발견 지도와 같음). */}
        {myPins.isFailed && (
          <button type="button" className="r-map-card__notice" onClick={myPins.retry}>
            <Icon name="alert" />
            마커를 불러오지 못했어요 <b>다시 불러오기</b>
          </button>
        )}
      </div>

      {isMapFailed ? (
        <EmptyState
          tone="error"
          title="지도를 불러오지 못했어요"
          message="지도를 불러와야 내 장소를 보여 줄 수 있어요. 지도의 ‘다시 불러오기’를 눌러 주세요."
        />
      ) : isLoadFailed ? (
        <EmptyState
          tone="error"
          title={MY_PLACES_LOAD_FAILED_TITLE}
          message={RETRY_LATER_MESSAGE}
          action={{
            label: "다시 불러오기",
            onClick: () => {
              retryCounts();
              myPins.retry();
            },
          }}
        />
      ) : (
        isEmpty && (
          <EmptyState
            icon="pin"
            title={MY_PLACES_EMPTY_TITLE}
            message="장소 검색에서 가고 싶은 가게를 찾아 하트를 누르면 가볼 곳으로 저장돼요. 다녀온 곳은 기록해 보세요."
            action={{ label: "장소 검색", onClick: () => setIsPlacesOpen(true) }}
          />
        )
      )}

      <ul className="r-mymap__stats" ref={statsRow}>
        {stats.map((stat) => (
          <li key={stat.category}>
            <button type="button" onClick={() => openCategoryList(stat.category)}>
              <span className={`r-mymap__stat-icon is-${stat.category}`}>
                <Icon name={stat.icon} filled={stat.icon === "heart"} />
              </span>
              <span>
                <b>{stat.label}</b>
                <small>{stat.count}곳</small>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {isSheet && (
        <MapListSheet
          listSheet={listSheet}
          label="지도에 보이는 내 장소"
          count={areaCount}
          // 보드 06-03의 "전체 장소 보기 N곳" 줄 자리: 내 장소 전부와 가게 검색(장소 검색 화면)으로 갑니다.
          titleAction={
            <button type="button" className="r-mymap__search" onClick={() => setIsPlacesOpen(true)}>
              <Icon name="search" />
              장소 검색
            </button>
          }
          sortOptions={MY_MAP_SORT_OPTIONS}
          sort={device ? sort : "priority"}
          canSortByDistance={!!device}
          onSortChange={setSort}
        >
          {/* 지도를 옮긴 뒤 새 목록 받기가 실패하면 앞 범위 목록은 그대로 두고 알립니다(발견의 "새 목록을 불러오지 못했어요"와 같음).
              처음부터 못 받아 보여 줄 목록이 없으면 "새"를 뺍니다. */}
          {isListFailed && (
            <RetryNote
              message={listItems.length ? "새 목록을 불러오지 못했어요." : "목록을 불러오지 못했어요."}
              onRetry={list.retry}
            />
          )}
          <MyMapPlaceList
            items={listItems}
            focusedId={focusedId}
            device={device}
            isLoading={isListLoading}
            // 내려 둔 동안은 보이는 몇 곳이면 되므로, 올렸을 때만 목록 끝에서 다음 20곳을 이어 받습니다.
            paging={isSheetUp ? list : undefined}
            onOpen={selectFromList}
          />
          {isScopeEmpty ? (
            <p className="r-mymap__empty-area">{MY_PLACE_CATEGORY_LABELS[scope as MyPlaceCategory]}이 아직 없어요.</p>
          ) : (
            // 목록과 핀을 모두 받은 뒤에만 "없어요"를 말합니다(받는 중·실패를 없음으로 알리지 않음).
            list.status === "loaded" &&
            myPins.isReady &&
            !listItems.length && (
              <p className="r-mymap__empty-area">
                이 지역엔 표시할 내 장소가 없어요.
                <button type="button" className="r-text-button" onClick={fitAllMine}>
                  내 장소 모두 보기
                </button>
              </p>
            )
          )}
        </MapListSheet>
      )}

      {isPlacesOpen && (
        <MyPlacesScreen device={device} onOpenPlace={openPlace} onClose={() => setIsPlacesOpen(false)} />
      )}
      {isGuideOpen && <MarkerGuideSheet variant="mymap" me={me} onClose={() => setIsGuideOpen(false)} />}
    </main>
  );
}
