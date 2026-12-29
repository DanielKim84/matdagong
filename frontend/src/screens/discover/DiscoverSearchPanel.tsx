import type { ReactNode } from "react";
import { useAppData } from "../../app/AppData";
import { FocusChip, SubscriptionChip } from "../../components/FilterChips";
import Icon from "../../components/Icon";
import SelectChip from "../../components/SelectChip";
import type { FoodFocus } from "../../models/tasteTags";
import { explainDistanceSort } from "./SortToggle";
import { detailFilterCount, SORT_OPTIONS, type DiscoverFilters, type SortOrder } from "./discoverModel";

// AI 추천은 비용 때문에 기능 플래그로 켤 때만 칩을 보여 줍니다.
const IS_AI_PICK_ENABLED = import.meta.env.VITE_FEATURE_AI_PICK === "true";

/**
 * 발견 위쪽의 검색창 · 큰 제목 · 칩 줄과 불러오기 상태 줄입니다.
 * 칩 줄은 맛객 탭과 같은 고르기 칩 셋입니다(2026-12-28 사용자 결정): 추천순 ▾(정렬) · 분야 ▾(식당 · 카페·디저트) · 구독 여부 ▾.
 * 정렬은 올린 목록 위 두 칸(SortToggle)과 같은 값이라 어느 쪽에서 바꿔도 함께 바뀝니다.
 * - 지도(보드 06-01): 칩 셋과 오른쪽 네모 필터 버튼. 음식 종류·카페 종류·취향 태그·매장 이용은 필터 화면에서 고릅니다.
 * - 검색 중(보드 05-01): "‘검색어’ 검색 결과 N곳"과 그 오른쪽 네모 "지도 보기" 버튼(아이콘만, 누르면 "목록 보기"), 회색 안내, 같은 칩 셋과 필터 버튼.
 *   검색 결과에도 필터가 그대로 적용됩니다(2026-12-28 사용자 결정: 보드에 맞추며 검색 중에 빠졌던 필터를 되살림).
 */
export default function DiscoverSearchPanel({
  region,
  filters,
  resultCount,
  hasRefreshFailed,
  onRetry,
  sort,
  canSortByDistance,
  onSortChange,
  isMapView,
  onMapViewChange,
  onFiltersChange,
  onFocusChange,
  onFilterOpen,
  notice,
}: {
  /** 지금 지도 가운데 동네 이름(모르면 빈 문자열). 제목에 씁니다. */
  region: string;
  filters: DiscoverFilters;
  /** 이번 검색어의 결과 수(서버 totalCount). 아직 이번 검색 결과를 받지 못했으면 null이라 수를 비워 둡니다. */
  resultCount: number | null;
  /** 새 조건으로 받기는 실패했지만 이전 조건의 목록을 그대로 보여 주는 중인지(지도를 옮긴 뒤 실패) */
  hasRefreshFailed: boolean;
  onRetry: () => void;
  sort: SortOrder;
  canSortByDistance: boolean;
  onSortChange: (sort: SortOrder) => void;
  /** 검색 결과를 지도로 보는 중인지(검색 중에만 씀) */
  isMapView: boolean;
  onMapViewChange: (isMapView: boolean) => void;
  onFiltersChange: (filters: DiscoverFilters) => void;
  /** 분야를 바꿉니다. 새 분야에 없는 종류 태그는 부르는 쪽이 풀어 줍니다(discoverModel withFocus). */
  onFocusChange: (focus: FoodFocus) => void;
  onFilterOpen: () => void;
  /** 검색창 아래 큰 제목 대신 둘 안내(위치 권한 없음, 보드 18-01). 있으면 제목은 "지도로 맛집 둘러보기"로 줄입니다. */
  notice?: ReactNode;
}) {
  const app = useAppData();
  const detailCount = detailFilterCount(filters);
  const query = app.query.trim();

  function chooseSort(next: SortOrder) {
    if (next === "distance" && !canSortByDistance) {
      explainDistanceSort(app.actions.notify);
      return;
    }
    onSortChange(next);
  }

  function openAiPick() {
    app.actions.notify({
      kind: "info",
      title: "AI 추천은 준비 중이에요",
      icon: "sparkle",
      message: "맛객 기록을 근거로 골라 주는 추천을 준비하고 있어요.",
    });
  }

  return (
    <div className="r-discover__top">
      <label className="r-search-field">
        <Icon name="search" />
        <span className="visually-hidden">맛집 검색</span>
        <input
          type="search"
          value={app.query}
          onChange={(event) => app.setQuery(event.target.value)}
          placeholder="지금, 어떤 맛집을 찾고 있나요?"
          enterKeyHint="search"
        />
        {app.query && (
          <button
            type="button"
            className="r-search-field__clear"
            aria-label="검색어 지우기"
            onClick={() => app.setQuery("")}
          >
            <Icon name="close" />
          </button>
        )}
      </label>

      {notice && !query ? (
        <>
          {notice}
          <h2 className="r-home-title r-home-title--sub">지도로 맛집 둘러보기</h2>
        </>
      ) : query ? (
        <>
          {/* 제목 오른쪽에 "지도 보기"를 아이콘만 둔 네모 버튼으로 둡니다(필터 버튼과 같은 모양, 2026-12-28 사용자 결정. 보드 05-01은 칩 줄
              오른쪽 글자 알약). 검색어가 길면 제목은 버튼 왼쪽에서 줄을 바꿉니다. */}
          <div className="r-discover__result-head">
            <h2 className="r-home-title">
              ‘{query}’ 검색 결과 {resultCount !== null ? `${resultCount}곳` : ""}
            </h2>
            <button
              type="button"
              className="r-discover-chips__filter"
              aria-label={isMapView ? "목록 보기" : "지도 보기"}
              onClick={() => onMapViewChange(!isMapView)}
            >
              <Icon name={isMapView ? "list" : "map"} />
            </button>
          </div>
          {/* 발견 검색은 지금 지도에 보이는 곳 안에서 맛객 기록이 있는 곳만 찾습니다(2026-12-22 사용자 지시, 서버 PlaceDiscoverService.list).
              보드 05-01 문구에 "지도에 보이는 곳"을 더했습니다. 카카오 전체 장소 검색은 내 지도에서 합니다. */}
          <p className="r-info-note">
            <Icon name="info" />
            지도 안에서 맛객 기록이 있는 곳만 표시돼요.
          </p>
        </>
      ) : (
        <h2 className="r-home-title">
          {region ? `${region}의` : "이 지역의"} 추천 기록을
          <br />
          지도에서 탐색해요.
        </h2>
      )}

      <div className="r-discover-chips" role="toolbar" aria-label={query ? "검색 결과 보기" : "지도 필터"}>
        <div className="r-chips r-filter-chips">
          {/* 맛객 탭 조건 줄(TastersScreen)과 같은 규칙: 정렬 칩은 늘 적용 중이라 코랄, 나머지는 기본값이 아닐 때만 코랄입니다. */}
          <SelectChip label="정렬" value={sort} options={SORT_OPTIONS} onChange={chooseSort} className="is-on" />
          <FocusChip focus={filters.focus} onChange={onFocusChange} />
          <SubscriptionChip value={filters.scope} onChange={(scope) => onFiltersChange({ ...filters, scope })} />
          {!query && IS_AI_PICK_ENABLED && (
            <button type="button" className="r-chip r-chip--accent" onClick={openAiPick}>
              <Icon name="sparkle" />
              AI 추천
            </button>
          )}
        </div>
        <button
          type="button"
          className={`r-discover-chips__filter ${detailCount ? "is-on" : ""}`}
          onClick={onFilterOpen}
          aria-label={detailCount ? `필터, ${detailCount}개 적용 중` : "필터"}
        >
          <Icon name="filter" />
          {detailCount > 0 && <i>{detailCount}</i>}
        </button>
      </div>

      {/* 이전 지도 범위의 목록을 그대로 둔 채 새로 받기만 실패했을 때의 작은 안내입니다. 보여 줄 목록이 없으면 화면이 오류 빈 화면을 보여 줍니다.
          불러오는 중 안내는 여기 두지 않습니다(줄이 생겼다 사라지며 지도와 목록이 위아래로 움직여서, 2026-12-23). 오래 걸리면 목록 위에
          가운데 표시를 띄웁니다(DiscoverScreen의 LoadingOverlay). */}
      {hasRefreshFailed && (
        <p className="r-discover-status" role="alert">
          새 목록을 불러오지 못했어요
          <button type="button" onClick={onRetry}>
            다시 불러오기
          </button>
        </p>
      )}
    </div>
  );
}
