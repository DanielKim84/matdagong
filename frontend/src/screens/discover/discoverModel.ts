import type { TasteTag } from "../../models/community";
import { isSeekableVisitTag, type TasteTagGroup } from "../../models/tasteTags";
import type { DiscoverQuery } from "../../services/places";
import type { Coordinates } from "../../utils/geo";

/**
 * 발견 화면(DiscoverScreen)의 필터·정렬 값입니다. 거르기·정렬·대표 맛객 고르기는 서버 SQL이 하므로(장소 모듈 PlaceDiscoverService,
 * 2026-12-22 점검 3번) 여기서는 고른 값을 다루고 서버 요청으로 바꾸기만 합니다. React 없이 값만 다룹니다.
 * 탭 저장소에 남기는 화면 상태(고른 조건·정렬)는 discoverStorage.ts가 맡습니다.
 */

/** 상단 칩의 "누구의 기록" 범위입니다. 내 기록·하트한 곳은 발견이 아니라 내 지도 탭에서 봅니다. */
type Scope = "all" | "subscribed" | "unsubscribed";
export type SortOrder = "priority" | "distance";
/** 지도에 보이는 영역(위도·경도) */
export type VisibleBounds = { south: number; west: number; north: number; east: number };

export type DiscoverFilters = {
  scope: Scope;
  /** 취향 사전의 큰 음식 종류 태그 하나. 빈 문자열이면 전체 */
  cuisine: string;
  /** 맛객 기록의 탐색 태그(여행·나들이·뷰·분위기). 모두 맞아야 보입니다. */
  tags: string[];
  /** 방문해 확인한 매장 정보(태그 사전의 매장 이용 태그 이름). 모두 맞아야 보입니다. */
  conditions: string[];
};

export const DEFAULT_FILTERS: DiscoverFilters = { scope: "all", cuisine: "", tags: [], conditions: [] };

/** label은 발견 위쪽 칩(보드 06-01), sheetLabel은 필터 화면 "맛객 관계"(보드 05-03)의 이름입니다. */
export const SCOPE_OPTIONS: { value: Scope; label: string; sheetLabel: string }[] = [
  { value: "all", label: "전체", sheetLabel: "전체" },
  { value: "subscribed", label: "구독", sheetLabel: "구독" },
  { value: "unsubscribed", label: "구독 안 한", sheetLabel: "구독 안 함" },
];

/**
 * 필터로 고를 만한 매장 이용 정보입니다. 태그 사전에서 찾아가는 이유가 될 수 있는 것(visitRole SEEK·BOTH)만 사전 순서로 두고,
 * 피하는 이유(주차 어려움·노키즈존·불친절 등)는 거르기 조건으로 쓰지 않습니다(그건 프로필 편집의 "피하고 싶은 조건"이 맡음).
 * 관리자가 숨긴 태그도 두지 않습니다.
 */
export function filterConditionsOf(tasteTags: TasteTag[]): string[] {
  return tasteTags.filter((tag) => isSeekableVisitTag(tag) && !tag.hidden).map((tag) => tag.name);
}

/**
 * 발견 필터의 취향 태그 묶음입니다. 보드 05-03대로 여행·나들이와 뷰·분위기만 둡니다(누구와·언제는 기록·프로필에서만 씀).
 * 관리자가 바꾸는 값이 아니라 화면 구성(보드) 규칙입니다. 음식 종류·매장 이용은 필터 화면이 따로 묶음을 둡니다.
 */
export const FILTER_TAG_GROUPS: readonly TasteTagGroup[] = ["TRAVEL", "MOOD"];

/**
 * 이전 필터 이름이 세션에 남아 있으면 현재 취향 사전에 있는 선택만 살립니다. 관리자가 숨긴 태그도 필터 칩에 없어(DiscoverScreen cuisineOptions·tagSections)
 * 끌 수 없으므로 함께 뺍니다.
 */
export function normalizeDiscoverFilters(filters: DiscoverFilters, tasteTags: TasteTag[]): DiscoverFilters {
  if (!tasteTags.length) return filters;
  const shown = tasteTags.filter((tag) => !tag.hidden);
  const cuisineNames = new Set(shown.filter((tag) => tag.tagGroup === "CUISINE").map((tag) => tag.name));
  const exploreNames = new Set(shown.filter((tag) => FILTER_TAG_GROUPS.includes(tag.tagGroup)).map((tag) => tag.name));
  const conditionNames = new Set<string>(filterConditionsOf(tasteTags));
  const cuisine = cuisineNames.has(filters.cuisine) ? filters.cuisine : "";
  const tags = filters.tags.filter((tag) => exploreNames.has(tag));
  const conditions = filters.conditions.filter((condition) => conditionNames.has(condition));
  return cuisine === filters.cuisine &&
    tags.length === filters.tags.length &&
    conditions.length === filters.conditions.length
    ? filters
    : { ...filters, cuisine, tags, conditions };
}

/** 화면 칩 값을 서버 요청 값(DiscoverScope·DiscoverSort)으로 바꿉니다. */
const SCOPE_REQUEST = { all: "ALL", subscribed: "SUBSCRIBED", unsubscribed: "UNSUBSCRIBED" } as const;

/**
 * 고른 필터·정렬을 서버 발견 요청의 거르기 칸으로 바꿉니다(services/places DiscoverQuery). 가까운 순은 내 위치를 모르면 서버가
 * 추천순으로 봅니다(화면 칩도 추천순으로 보임).
 */
export function discoverFilterQuery(
  filters: DiscoverFilters,
  sort: SortOrder,
  position: Coordinates | null,
): Pick<DiscoverQuery, "scope" | "cuisine" | "tags" | "conditions" | "sort" | "position"> {
  return {
    scope: SCOPE_REQUEST[filters.scope],
    cuisine: filters.cuisine,
    tags: filters.tags,
    conditions: filters.conditions,
    sort: sort === "distance" ? "DISTANCE" : "RECOMMENDED",
    position,
  };
}

/** 범위를 아직 모르면(null) 모든 장소를 안에 있는 것으로 봅니다. */
export function isInBounds(place: Coordinates, bounds: VisibleBounds | null): boolean {
  return (
    !bounds ||
    (place.latitude >= bounds.south &&
      place.latitude <= bounds.north &&
      place.longitude >= bounds.west &&
      place.longitude <= bounds.east)
  );
}

/**
 * 사전 순서의 태그 이름을 장소 수가 많은 순으로 다시 놓습니다(필터 화면 태그 순서). 수는 서버가 지금 지도 범위에서 센 값입니다
 * (DiscoverPage.tagCounts). 수가 같으면 사전 순서를 지킵니다.
 */
export function sortByUsage(names: string[], counts: Record<string, number>): string[] {
  return [...names].sort((left, right) => (counts[right] ?? 0) - (counts[left] ?? 0));
}

/** 범위(상단 칩)를 뺀 세부 조건 수입니다. */
export function detailFilterCount(filters: DiscoverFilters): number {
  return (filters.cuisine ? 1 : 0) + filters.tags.length + filters.conditions.length;
}
