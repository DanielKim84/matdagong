import { useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import SelectChip from "../../components/SelectChip";
import { EmptyState, SectionHead, Skeleton, TopBar } from "../../components/ui";
import type {
  BrowseSort,
  TasterFocusFilter,
  TasterScope,
  TasterSubscriptionFilter as SubscriptionFilter,
} from "../../models/community";
import type { Taster } from "../../models/place";
import { areaMatchOf } from "../../models/region";
import type { AreaMatch, TasterBrowseQuery } from "../../services/community";
import { formatNumber } from "../../utils/format";
import type { Coordinates } from "../../utils/geo";
import RecommendCard from "./RecommendCard";
import { TasterFocusChip, TasterRegionChip } from "./TasterFilters";
import TasterRows from "./TasterRows";
import { ScopeNotice, isScopeReady } from "./TasterScopeNotice";
import { myAreaLabel } from "./tasterData";
import { useOnDemandLocation } from "./useOnDemandLocation";
import { useTasterBrowse } from "./useTasterBrowse";

/**
 * "추천 ▾": 추천순은 믿고 가는 맛객 → 신뢰 % → 취향 % → 입맛 다름, 그다음 구독자 · 기록 많은 순입니다. 줄 세우기는 서버가 합니다
 * (커뮤니티 TasterService.browse, 같은 기준을 화면에서 쓰는 곳은 models/trust compareByTrust).
 */
const SORT_OPTIONS: { value: BrowseSort; label: string }[] = [
  { value: "TASTE", label: "추천" },
  { value: "SUBSCRIBERS", label: "구독자순" },
  { value: "RECORDS", label: "기록순" },
];
const SUBSCRIPTION_OPTIONS: { value: SubscriptionFilter; label: string }[] = [
  // 기본값 이름이 "구독"이면 구독 중으로 읽혀서, 무엇을 고르는 칩인지 드러나게 "구독 여부"로 둡니다.
  { value: "ALL", label: "구독 여부" },
  { value: "SUBSCRIBED", label: "구독 중" },
  { value: "UNSUBSCRIBED", label: "구독 안 함" },
];

/**
 * 맛객 탭(#tasters, 보드 08-01·08-02): 로고 아래 맛객 검색창, "나와 잘 맞을 맛객을 추천해요" 제목, 추천 ▾ · 분야 ▾ · 활동 지역 ▾ · 구독 ▾ 칩,
 * 맨 앞 한 명은 큰 추천 카드, 나머지는 맛객 줄로 이어집니다. 서버가 조건대로 거르고 줄 세워 20명씩 주므로 목록 끝("더 보기")에서
 * 다음 묶음을 받습니다(useTasterBrowse). 검색어를 넣으면 "맛객 검색" 결과 줄만 보여 줍니다(검색은 다른 조건을 보지 않음). 구독 중·나를 구독한 사람 목록은 구독 관리(#subscriptions)에서 봅니다.
 */
export default function TastersScreen() {
  const app = useAppData();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<TasterScope>("ALL");
  const [focus, setFocus] = useState<TasterFocusFilter>("ALL");
  const [sort, setSort] = useState<BrowseSort>("TASTE");
  const [subscription, setSubscription] = useState<SubscriptionFilter>("ALL");
  // 조건이 하나라도 기본값(추천 · 분야 전체 · 전체 지역 · 구독 여부 전체)이 아니면 고르기 목록 맨 아래 "전체 초기화"로 한 번에 되돌립니다.
  const isFiltered = sort !== "TASTE" || focus !== "ALL" || scope !== "ALL" || subscription !== "ALL";
  function resetFilters() {
    setSort("TASTE");
    setFocus("ALL");
    setScope("ALL");
    setSubscription("ALL");
  }
  const resetAction = isFiltered
    ? { label: "전체 초기화", icon: "rotate-ccw" as const, onPick: resetFilters }
    : undefined;
  const location = useOnDemandLocation();
  const myAreas = app.myProfile?.activityScope === "TRAVEL" ? [] : (app.myProfile?.activityRegions ?? []);
  const myArea = myAreaLabel(app.myProfile);
  const keyword = query.trim();
  const browse = useTasterBrowse(
    app.accessToken,
    keyword
      ? { sort: "TASTE", focus: "ALL", scope: "ALL", subscription: "ALL", query: keyword }
      : isScopeReady(scope, location, myArea)
        ? browseQuery(sort, focus, scope, subscription, location.position, myAreas)
        : null,
    app.actions.rememberTasters,
  );
  const list = browse.items;
  // 줄의 "기록 N곳" 알약: 검색 결과는 전체 기록 수, 둘러보기는 고른 지역 안 기록 수(기록순 정렬과 같은 수, 서버가 셈)입니다.
  const isScopeCounted = !keyword && (scope === "NEARBY" || scope === "MY_AREA");
  const recordCountOf = (taster: Taster) => (isScopeCounted ? taster.scopeRecordCount : taster.publicRecordCount) ?? 0;
  const isFirstLoading = browse.status === "loading";

  return (
    <main className="r-screen r-tasters">
      {/* 검색 중에는 로고 대신 "맛객 검색" 큰 제목을 둡니다(보드 08-02). */}
      {keyword ? (
        <header className="r-topbar r-topbar--brand">
          <h1 className="r-tasters-search-title">맛객 검색</h1>
        </header>
      ) : (
        <TopBar title="맛다공 맛객" isBrand />
      )}

      <div className="r-tasters-body">
        <label className="r-search-field">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="맛객을 찾아보세요."
            aria-label="맛객 검색어"
          />
          {query && (
            <button
              type="button"
              className="r-search-field__clear"
              aria-label="검색어 지우기"
              onClick={() => setQuery("")}
            >
              <Icon name="close" />
            </button>
          )}
        </label>

        {keyword ? (
          <section className="r-tasters-section" aria-label="검색 결과">
            <SectionHead title={isFirstLoading ? "검색 결과" : `검색 결과 ${formatNumber(browse.totalCount)}명`} />
            {isFirstLoading ? (
              <Skeleton shape="row" count={4} label="맛객을 찾고 있어요…" />
            ) : browse.status === "failed" ? (
              <EmptyState
                tone="error"
                title="맛객을 찾지 못했어요"
                message={RETRY_LATER_MESSAGE}
                action={{ label: "다시 찾기", onClick: browse.retry }}
              />
            ) : list.length ? (
              <>
                <TasterRows tasters={list} recordCountOf={recordCountOf} />
                <ListMore
                  hasMore={browse.hasMore}
                  onMore={browse.loadMore}
                  itemCount={list.length}
                  isLoading={browse.isLoadingMore}
                />
              </>
            ) : (
              <EmptyState
                icon="search"
                title={`‘${query.trim()}’에 맞는 맛객이 없어요`}
                message="다른 닉네임이나 지역, 취향 태그로 찾아보세요."
                // 검색 결과가 없으면 어느 검색이든 "검색어 지우기"(발견 · 내 지도 · 기록하기 · 지역 선택과 같음)
                action={{ label: "검색어 지우기", onClick: () => setQuery("") }}
              />
            )}
          </section>
        ) : (
          <>
            <h2 className="r-home-title">나와 잘 맞을 맛객을 추천해요</h2>
            {/*
             * 보드 08-01: 정렬 칩은 늘 적용 중이라 코랄, 나머지는 흰 칩이고 기본값이 아닐 때만 코랄입니다. 넷 다 같은 고르기 칩(SelectChip)이고,
             * 기본값이 아닌 조건이 하나라도 있으면 어느 칩을 펼쳐도 목록 맨 아래에 "전체 초기화" 줄이 있어 넷을 한 번에 되돌립니다
             * (2026-12-04: 칩 줄에 초기화 칩을 따로 띄우니 배치가 갑자기 바뀌어 이상했음).
             */}
            <div className="r-chips r-tasters-filters" role="toolbar" aria-label="맛객 조건">
              <SelectChip
                label="정렬"
                value={sort}
                options={SORT_OPTIONS}
                onChange={setSort}
                action={resetAction}
                className="is-on"
              />
              <TasterFocusChip focus={focus} onFocusChange={setFocus} action={resetAction} />
              <TasterRegionChip
                scope={scope}
                onScopeChange={setScope}
                location={location}
                myArea={myArea}
                myAreas={myAreas}
                hasTravel={browse.hasTravelers}
                action={resetAction}
              />
              <SelectChip
                label="구독"
                value={subscription}
                options={SUBSCRIPTION_OPTIONS}
                onChange={setSubscription}
                action={resetAction}
                className={subscription !== "ALL" ? "is-on" : ""}
              />
            </div>
            {!isScopeReady(scope, location, myArea) ? (
              // 내 주변인데 위치를 모르거나 내 지역이 없으면 목록 대신 안내 하나만 보여 줍니다.
              <ScopeNotice scope={scope} location={location} myArea={myArea} />
            ) : isFirstLoading ? (
              <Skeleton shape="row" count={4} label="맛객을 불러오고 있어요…" />
            ) : browse.status === "failed" ? (
              <EmptyState
                tone="error"
                title="맛객을 불러오지 못했어요"
                message={RETRY_LATER_MESSAGE}
                action={{ label: "다시 불러오기", onClick: browse.retry }}
              />
            ) : list.length ? (
              <>
                <RecommendCard taster={list[0]} recordCount={recordCountOf(list[0])} />
                {list.length > 1 && <TasterRows tasters={list.slice(1)} recordCountOf={recordCountOf} sort={sort} />}
                <ListMore
                  hasMore={browse.hasMore}
                  onMore={browse.loadMore}
                  itemCount={list.length}
                  isLoading={browse.isLoadingMore}
                />
              </>
            ) : (
              <EmptyState
                icon="people"
                title={
                  scope === "MY_AREA"
                    ? `${myArea}에 기록한 맛객이 아직 없어요`
                    : isFiltered
                      ? "이 조건에 맞는 맛객이 아직 없어요"
                      : "아직 둘러볼 맛객이 없어요"
                }
                // 조건을 바꾸지 않았는데 비었으면(맛객이 아직 없음) 칩을 고르라고 하지 않습니다.
                message={
                  scope === "MY_AREA" || isFiltered
                    ? "위쪽 칩에서 다른 조건을 골라 보세요."
                    : "맛객이 맛집을 기록하면 여기에 보여요."
                }
                // 발견의 "조건 초기화"와 같은 이름으로 조건을 한 번에 되돌립니다.
                action={isFiltered ? { label: "조건 초기화", onClick: resetFilters } : undefined}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}

/**
 * 고른 조건을 서버 요청으로 바꿉니다. 내 주변은 지금 위치, 내 지역은 내 활동 지역을 주소와 견줄 모양(models/region areaMatchOf)으로
 * 함께 보냅니다(서버가 그 범위 안 기록 수를 셈). 시·도를 알 수 없는 지역 이름은 보내지 않습니다.
 */
function browseQuery(
  sort: BrowseSort,
  focus: TasterFocusFilter,
  scope: TasterScope,
  subscription: SubscriptionFilter,
  position: Coordinates | null,
  myAreas: string[],
): Omit<TasterBrowseQuery, "cursor"> {
  const base = { sort, focus, scope, subscription };
  if (scope === "NEARBY" && position) return { ...base, latitude: position.latitude, longitude: position.longitude };
  if (scope === "MY_AREA")
    return { ...base, areas: myAreas.map(areaMatchOf).filter((area): area is AreaMatch => area !== null) };
  return base;
}
