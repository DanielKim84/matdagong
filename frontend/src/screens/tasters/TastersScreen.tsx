import { useMemo, useState } from "react";
import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import SelectChip from "../../components/SelectChip";
import { EmptyState, SectionHead, Skeleton, TopBar } from "../../components/ui";
import { useListPage } from "../../hooks/useListPage";
import RecommendCard from "./RecommendCard";
import { TasterFocusChip, TasterRegionChip } from "./TasterFilters";
import TasterRows from "./TasterRows";
import { ScopeNotice, isScopeReady } from "./TasterScopeNotice";
import {
  filterBrowseTasters,
  myAreaLabel,
  hasTravelers,
  kindsByTaster,
  recordCounter,
  searchTasters,
  tasterLoadState,
  type BrowseSort,
  type ScopeContext,
  type TasterFocusFilter,
  type TasterScope,
} from "./tasterData";
import { useOnDemandLocation } from "./useOnDemandLocation";
import { useScopedTasterStats } from "./useScopedTasterStats";

type SubscriptionFilter = "ALL" | "SUBSCRIBED" | "UNSUBSCRIBED";

/** "추천 ▾": 추천순은 믿고 가는 맛객 → 신뢰 % → 취향 % → 입맛 다름(models/trust compareByTrust), 그다음 구독자 · 기록 많은 순입니다. */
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
 * 맨 앞 한 명은 큰 추천 카드, 나머지는 맛객 줄로 이어집니다(조건에 드는 맛객 전체, "맛객 더 보기"로 늘림).
 * 검색어를 넣으면 "맛객 검색" 결과 줄만 보여 줍니다. 구독 중·나를 구독한 사람 목록은 구독 관리(#subscriptions)에서 봅니다.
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
  // 내 주변·내 지역 안 기록 수는 내 위치·활동 지역을 넣어 서버에서 따로 받습니다(그 범위를 골랐을 때만).
  const scopedStats = useScopedTasterStats(app.accessToken, scope, location.position, myAreas);
  const scopeContext: ScopeContext = { position: location.position, myArea, myAreas, scopedStats };
  const isScopeCounting =
    (scope === "NEARBY" || scope === "MY_AREA") && isScopeReady(scope, location, myArea) && !scopedStats;

  const stats = app.tasterStats;
  // 분야 거르기는 맛객이 고른 값 대신 공개 기록의 가게 분류로 정합니다(서버가 센 카페 수, tasterData.kindsByTaster).
  const kinds = useMemo(() => kindsByTaster(stats), [stats]);
  const others = app.browseTasters.filter((taster) => !app.isMyTasterId(taster.tasterId));
  const keyword = query.trim().toLowerCase();
  const searchResults = searchTasters(others, keyword);
  // 줄의 "기록 N곳" 알약: 검색 결과는 전체 기록 수, 둘러보기는 고른 지역 안 기록 수(기록순 정렬과 같은 수)입니다.
  const totalRecordCount = recordCounter("ALL", stats, scopeContext);
  const scopeRecordCount = recordCounter(scope, stats, scopeContext);
  // 둘러보기 목록은 맛객 정보(/tasters, communityStatus)와 공개 기록을 남긴 맛객(서버가 센 맛객 숫자, tasterStatsStatus)을 함께 써서
  // 둘 중 하나라도 처음 불러오는 중이면 불러오는 중, 처음 불러오기가 실패하면 그쪽 다시 불러오기를 보여 줍니다(tasterLoadState).
  const loadState = tasterLoadState(app, app.browseTasters.length > 0);
  const list = filterBrowseTasters(others, scope, focus, sort, stats, kinds, scopeContext).filter((taster) => {
    if (subscription === "ALL") return true;
    return app.subscriptionIds.includes(taster.tasterId) === (subscription === "SUBSCRIBED");
  });

  // 맨 앞 한 명은 큰 추천 카드, 나머지 줄은 20명씩 그리고 끝에 닿으면 더 붙입니다. 조건을 바꾸면 처음부터 보여 줍니다.
  const page = useListPage(list.slice(1), `${scope}|${focus}|${sort}|${subscription}`);
  // 검색 결과도 둘러보기처럼 20명씩 그립니다(검색어가 바뀌면 처음부터).
  const searchPage = useListPage(searchResults, keyword);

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
            <SectionHead title={`검색 결과 ${searchResults.length}명`} />
            {searchResults.length ? (
              <>
                <TasterRows tasters={searchPage.shown} recordCountOf={totalRecordCount} />
                <ListMore
                  hasMore={searchPage.hasMore}
                  onMore={searchPage.showMore}
                  itemCount={searchPage.shown.length}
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
        ) : loadState.kind === "loading" ? (
          <Skeleton shape="row" count={4} label="맛객을 불러오고 있어요…" />
        ) : loadState.kind === "failed" ? (
          <EmptyState
            tone="error"
            title="맛객을 불러오지 못했어요"
            message={loadState.message}
            action={{ label: "다시 불러오기", onClick: loadState.retry }}
          />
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
                hasTravel={hasTravelers(others)}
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
            ) : isScopeCounting ? (
              <Skeleton shape="row" count={4} label="맛객을 불러오고 있어요…" />
            ) : list.length ? (
              <>
                <RecommendCard taster={list[0]} recordCount={scopeRecordCount(list[0])} />
                {page.shown.length > 0 && (
                  <TasterRows tasters={page.shown} recordCountOf={scopeRecordCount} sort={sort} />
                )}
                <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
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
