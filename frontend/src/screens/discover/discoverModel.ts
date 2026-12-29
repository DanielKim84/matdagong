import { MY_LOCATION_RADIUS_METERS } from "../../hooks/useMapPositionCamera";
import type { DiscoverQuery } from "../../services/places";
import type { SortOrder } from "../../models/map";
import type { SubscriptionFilter, TasteTag } from "../../models/community";
import { isSeekableVisitTag, type FoodFocus, type TasteTagGroup } from "../../models/tasteTags";
import type { Coordinates } from "../../utils/geo";

/**
 * 발견 화면(DiscoverScreen)의 필터·정렬 값입니다. 거르기·정렬·대표 맛객 고르기는 서버 SQL이 하므로(장소 모듈 PlaceDiscoverService,
 * 2026-12-22 점검 3번) 여기서는 고른 값을 다루고 서버 요청으로 바꾸기만 합니다. React 없이 값만 다룹니다.
 * 탭 저장소에 남기는 화면 상태(고른 조건·정렬)는 discoverStorage.ts가 맡습니다.
 */

/**
 * 필터 "내 위치에서 보기"에서 고르는 거리(m)입니다. 맛집을 거르지 않고, 적용할 때 내 위치를 가운데 두고 그 거리가 꼭 차게 지도만
 * 맞춥니다(2026-12-28: 보드 적용 전 반경 고르기를 되살림). 첫 값은 지도가 처음 열릴 때의 거리(hooks/useMapPositionCamera MY_LOCATION_RADIUS_METERS, 500m)입니다.
 */
export const VIEW_RADIUS_OPTIONS = [
  { value: MY_LOCATION_RADIUS_METERS, label: "500m" },
  { value: 1000, label: "1km" },
  { value: 5000, label: "5km" },
  { value: 10000, label: "10km" },
] as const;
export type ViewRadius = (typeof VIEW_RADIUS_OPTIONS)[number]["value"];

export type DiscoverFilters = {
  /** 칩 줄 "구독 여부": 누구의 기록을 볼지(전체 · 구독 중 · 구독 안 함). 내 기록·하트한 곳은 발견이 아니라 내 지도 탭에서 봅니다. */
  scope: SubscriptionFilter;
  /** 칩 줄 "분야": 식당만 · 카페·디저트만(가게 분류 기준, 서버 DiscoverFocus) */
  focus: FoodFocus;
  /**
   * 음식 종류와 카페 종류 태그(여러 개 고름). 고른 것 중 하나라도 기록된 곳을 찾습니다(2026-12-23 사용자 결정, 그전엔 하나만 고름).
   * 분야에 맞는 묶음의 태그만 담습니다(식당이면 음식 종류, 카페·디저트면 카페 종류, withFocus).
   */
  cuisines: string[];
  /** 맛객 기록의 탐색 태그(여행·나들이·뷰·분위기·누구와·언제). 모두 맞아야 보입니다. */
  tags: string[];
  /** 방문해 확인한 매장 정보(태그 사전의 매장 이용 태그 이름). 모두 맞아야 보입니다. */
  conditions: string[];
};

export const DEFAULT_FILTERS: DiscoverFilters = { scope: "ALL", focus: "ALL", cuisines: [], tags: [], conditions: [] };

/** 목록 정렬 이름입니다. 칩 줄의 정렬 칩(DiscoverSearchPanel)과 올린 목록 위 두 칸(SortToggle)이 같은 값을 함께 씁니다. */
export const DISCOVER_SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "priority", label: "추천순" },
  { value: "distance", label: "가까운순" },
];

/**
 * 분야마다 필터 화면에 보이는 "종류" 태그 묶음입니다: 식당은 음식 종류, 카페·디저트는 카페 종류, 전체는 둘 다. 기록하기가 가게 종류로
 * 태그 묶음을 정하는 짝(models/tasteTags GROUPS_BY_FOOD_KIND)과 같은 뜻입니다.
 */
export const KIND_TAG_GROUPS: Record<FoodFocus, readonly TasteTagGroup[]> = {
  ALL: ["CUISINE", "CAFE"],
  RESTAURANT: ["CUISINE"],
  CAFE_DESSERT: ["CAFE"],
};

/**
 * 필터 화면의 태그 묶음(제목 + 칩)입니다: 묶음마다 고를 수 있는 태그 이름을 사전 순서(관리자 "태그 관리"의 sort_order, 취향 설정·
 * 기록하기와 같은 순서)로 담고, 태그가 없는 묶음은 뺍니다. 관리자가 숨긴 태그는 새로 고를 수 없는 태그라 두지 않습니다
 * (TasteTagPicker와 같은 기준). 종류 태그(KIND_TAG_GROUPS)와 취향 태그(FILTER_TAG_GROUPS) 묶음이 함께 씁니다.
 */
export function tagSectionsOf(
  tasteTags: TasteTag[],
  groups: readonly TasteTagGroup[],
): { group: TasteTagGroup; tags: string[] }[] {
  return groups
    .map((group) => ({
      group,
      tags: tasteTags.filter((tag) => tag.tagGroup === group && !tag.hidden).map((tag) => tag.name),
    }))
    .filter((section) => section.tags.length > 0);
}

/** 그 묶음들에서 고를 수 있는 태그 이름입니다(tagSectionsOf와 같은 기준). */
function tagNamesIn(tasteTags: TasteTag[], groups: readonly TasteTagGroup[]): Set<string> {
  return new Set(tagSectionsOf(tasteTags, groups).flatMap((section) => section.tags));
}

/**
 * 분야를 바꾼 필터입니다. 새 분야에 보이지 않는 종류 태그(식당으로 바꿨는데 남은 카페 종류 등)는 풀어 줍니다. 필터 화면에 보이지 않는
 * 조건이 남아 결과가 0곳이 되지 않게 하려는 것입니다.
 */
export function withFocus(filters: DiscoverFilters, focus: FoodFocus, tasteTags: TasteTag[]): DiscoverFilters {
  const allowed = tagNamesIn(tasteTags, KIND_TAG_GROUPS[focus]);
  return { ...filters, focus, cuisines: filters.cuisines.filter((name) => allowed.has(name)) };
}

/**
 * 필터로 고를 만한 매장 이용 정보입니다. 태그 사전에서 찾아가는 이유가 될 수 있는 것(visitRole SEEK·BOTH)만 사전 순서로 두고,
 * 피하는 이유(주차 어려움·노키즈존·불친절 등)는 거르기 조건으로 쓰지 않습니다(그건 프로필 편집의 "피하고 싶은 조건"이 맡음).
 * 관리자가 숨긴 태그도 두지 않습니다.
 */
export function filterConditionsOf(tasteTags: TasteTag[]): string[] {
  return tasteTags.filter((tag) => isSeekableVisitTag(tag) && !tag.hidden).map((tag) => tag.name);
}

/**
 * 발견 필터의 취향 태그 묶음입니다: 여행·나들이 · 뷰·분위기 · 누구와·언제. 누구와·언제는 보드 05-03 그림에 없어 보드에 맞추며 뺐다가
 * 되살렸습니다(2026-12-28 사용자 지적: 보드는 디자인 기준일 뿐이고 원래 있던 기능은 지켜야 함. 보드 적용 전 필터에 있던 묶음).
 * 관리자가 바꾸는 값이 아니라 화면 구성 규칙입니다. 음식 종류·카페 종류(KIND_TAG_GROUPS)·매장 이용은 필터 화면이 따로 묶음을 둡니다.
 */
export const FILTER_TAG_GROUPS: readonly TasteTagGroup[] = ["TRAVEL", "MOOD", "OCCASION"];

/**
 * 이전 필터 이름이 세션에 남아 있으면 현재 취향 사전에 있는 선택만 살립니다. 관리자가 숨긴 태그도 필터 칩에 없어(FilterScreen의 종류·취향 태그 묶음 tagSectionsOf)
 * 끌 수 없으므로 함께 뺍니다.
 */
export function normalizeDiscoverFilters(filters: DiscoverFilters, tasteTags: TasteTag[]): DiscoverFilters {
  if (!tasteTags.length) return filters;
  const cuisineNames = tagNamesIn(tasteTags, KIND_TAG_GROUPS[filters.focus]);
  const exploreNames = tagNamesIn(tasteTags, FILTER_TAG_GROUPS);
  const conditionNames = new Set<string>(filterConditionsOf(tasteTags));
  const cuisines = filters.cuisines.filter((name) => cuisineNames.has(name));
  const tags = filters.tags.filter((tag) => exploreNames.has(tag));
  const conditions = filters.conditions.filter((condition) => conditionNames.has(condition));
  return cuisines.length === filters.cuisines.length &&
    tags.length === filters.tags.length &&
    conditions.length === filters.conditions.length
    ? filters
    : { ...filters, cuisines, tags, conditions };
}

/**
 * 고른 필터·정렬을 서버 발견 요청의 거르기 칸으로 바꿉니다(services/places DiscoverQuery). 가까운순은 내 위치를 모르면 서버가
 * 추천순으로 봅니다(화면 칩도 추천순으로 보임).
 */
export function discoverFilterQuery(
  filters: DiscoverFilters,
  sort: SortOrder,
  position: Coordinates | null,
): Pick<DiscoverQuery, "scope" | "focus" | "cuisines" | "tags" | "conditions" | "sort" | "position"> {
  return {
    scope: filters.scope,
    focus: filters.focus,
    cuisines: filters.cuisines,
    tags: filters.tags,
    conditions: filters.conditions,
    sort: sort === "distance" ? "DISTANCE" : "RECOMMENDED",
    position,
  };
}

/** 칩 줄에서 고르는 것(구독 여부 · 분야)을 뺀, 필터 화면의 세부 조건 수입니다(필터 버튼 위 숫자). */
export function detailFilterCount(filters: DiscoverFilters): number {
  return filters.cuisines.length + filters.tags.length + filters.conditions.length;
}
