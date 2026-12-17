import { isMyTaster, placeNeighborhood, type Place, type Taster } from "../../models/place";
import { isSeekableVisitTag, type TasteTagGroup } from "../../models/tasteTags";
import type { TasteTag } from "../../models/community";
import { compareByTrust, isTrustedTaster } from "../../models/trust";
import { formatDistance, mainCategory } from "../../utils/format";
import { distanceMeters, type Coordinates } from "../../utils/geo";

/**
 * 발견 화면(DiscoverScreen)의 필터·정렬·대표 맛객 고르기 계산입니다. 내 지도도 범위·정렬·대표 맛객 계산을 함께 씁니다.
 * React 없이 장소 목록만 다룹니다.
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

/** 발견 필터의 취향 태그 묶음입니다. 보드 05-03대로 여행·나들이와 뷰·분위기만 둡니다(누구와·언제는 기록·프로필에서만 씀). */
export const FILTER_TAG_GROUPS: readonly TasteTagGroup[] = ["TRAVEL", "MOOD"];

/**
 * 이전 필터 이름이 세션에 남아 있으면 현재 취향 사전에 있는 선택만 살립니다. 관리자가 숨긴 태그도 필터 칩에 없어(useDiscoverPlaces)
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

/** 화면이 장소를 판단할 때 쓰는 계정 관계입니다. */
export type PlaceContext = {
  subscriptions: Set<string>;
  device: Coordinates | null;
  matchOf: (taster: Taster) => number;
};

/**
 * 발견은 새 맛집을 찾는 곳이라 다른 맛객의 기록만 보여 줍니다. 장소에서 내 기록을 빼고, 다른 맛객 기록이 없는 곳(내 기록·하트만 있는 곳)은 뺍니다.
 * 내 기록·다녀온 곳·가볼 곳은 내 지도 탭이 보여 줍니다.
 */
export function discoverPlaces(places: Place[]): Place[] {
  return places
    .map((place) => {
      const tasters = place.tasters.filter((taster) => !isMyTaster(taster));
      return tasters.length === place.tasters.length ? place : { ...place, tasters, recordCount: tasters.length };
    })
    .filter((place) => place.tasters.length > 0);
}

function isSubscribedPlace(place: Place, ctx: PlaceContext): boolean {
  return place.tasters.some((taster) => ctx.subscriptions.has(taster.tasterId));
}

/** 아직 구독하지 않은 맛객(구독하지 않은 신뢰 맛객 포함)의 기록이 있는 장소입니다. 내 기록만 있는 곳은 빠집니다. */
function isUnsubscribedPlace(place: Place, ctx: PlaceContext): boolean {
  return place.tasters.some((taster) => !isMyTaster(taster) && !ctx.subscriptions.has(taster.tasterId));
}

/**
 * 범위(구독·구독 안 한)를 골랐을 때 장소의 맛객을 그 범위의 맛객만 남깁니다. 한 장소를 구독한 맛객과 구독하지 않은 맛객이
 * 함께 기록했어도, "구독 안 한"에서는 카드·목록이 구독하지 않은 맛객으로 그려지고 반대도 마찬가지입니다.
 * 전체는 그대로 둡니다. 맛집 상세는 이와 상관없이 모든 맛객 기록을 보여 줍니다.
 */
export function scopedPlace(place: Place, scope: Scope, ctx: PlaceContext): Place {
  const isInScope =
    scope === "subscribed"
      ? (taster: Taster) => ctx.subscriptions.has(taster.tasterId)
      : scope === "unsubscribed"
        ? (taster: Taster) => !ctx.subscriptions.has(taster.tasterId)
        : null;
  if (!isInScope) return place;
  const tasters = place.tasters.filter(isInScope);
  // 카드의 "추천한 맛객 N명"은 이 범위의 맛객 수로 맞춥니다.
  return { ...place, tasters, recordCount: tasters.length };
}

/** 추천순 정렬에만 씁니다. 필터와 지도 핀은 취향 %로 나누지 않습니다. */
function isMatchedPlace(place: Place, ctx: PlaceContext): boolean {
  return place.tasters.some((taster) => !isMyTaster(taster) && ctx.matchOf(taster) > 0);
}

/** 믿고 가는 맛객(신뢰 등급이 있는 맛객)이 기록한 장소인지 확인합니다. */
function isTrustedPlace(place: Place): boolean {
  return place.tasters.some((taster) => !isMyTaster(taster) && isTrustedTaster(taster));
}

function placeTags(place: Place): string[] {
  return [
    ...new Set(
      place.tasters
        .flatMap((taster) => taster.tags ?? [])
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

/** 매장 이용 조건은 기록마다 있으므로, 범위로 거른 장소(scopedPlace)의 기록에서만 모읍니다. */
function placeConditions(place: Place): string[] {
  return [...new Set(place.tasters.flatMap((taster) => taster.visitConditions ?? []))];
}

function distanceTo(place: Place, ctx: PlaceContext): number | null {
  return ctx.device ? distanceMeters(ctx.device, place) : null;
}

/** 목록·카드의 "음식 종류 · 거리 · 동네" 한 줄입니다(보드 05-01). */
export function placeSummary(place: Place, ctx: PlaceContext): string {
  return [mainCategory(place.category), formatDistance(distanceTo(place, ctx)), placeNeighborhood(place)]
    .filter(Boolean)
    .join(" · ");
}

/** 범위를 아직 모르면(null) 모든 장소를 안에 있는 것으로 봅니다. */
export function isInBounds(place: Place, bounds: VisibleBounds | null): boolean {
  return (
    !bounds ||
    (place.latitude >= bounds.south &&
      place.latitude <= bounds.north &&
      place.longitude >= bounds.west &&
      place.longitude <= bounds.east)
  );
}

/**
 * 필터(맛객 관계 · 음식 종류 · 취향 태그 · 매장 이용)에 맞는 장소인지 봅니다. 태그·매장 이용은 고른 관계의 기록(scopedPlace)만 보고,
 * 고른 것을 모두 가져야 맞습니다.
 */
export function matchesFilters(place: Place, filters: DiscoverFilters, ctx: PlaceContext): boolean {
  if (filters.scope === "subscribed" && !isSubscribedPlace(place, ctx)) return false;
  if (filters.scope === "unsubscribed" && !isUnsubscribedPlace(place, ctx)) return false;
  const scoped = scopedPlace(place, filters.scope, ctx);
  if (filters.cuisine && !placeTags(scoped).includes(filters.cuisine)) return false;
  if (filters.tags.length) {
    const tags = placeTags(scoped);
    if (!filters.tags.every((tag) => tags.includes(tag))) return false;
  }
  if (filters.conditions.length) {
    const conditions = placeConditions(scoped);
    if (!filters.conditions.every((condition) => conditions.includes(condition))) return false;
  }
  return true;
}

/** 믿고 가는 맛객 → 구독 → 취향 맞는 맛객 → 그 밖의 순서입니다. */
function priorityOf(place: Place, ctx: PlaceContext): number {
  if (isTrustedPlace(place)) return 0;
  if (isSubscribedPlace(place, ctx)) return 1;
  if (isMatchedPlace(place, ctx)) return 2;
  return 3;
}

/** 대표 맛객의 점수(신뢰 %가 있으면 그것, 없으면 취향 %)입니다. 추천순에서 같은 단계끼리 비교할 때 씁니다. */
function leadScoreOf(place: Place, ctx: PlaceContext): number {
  const lead = leadTaster(place, ctx);
  if (!lead || isMyTaster(lead)) return 0;
  return lead.trustScore ?? ctx.matchOf(lead);
}

/**
 * 추천순은 우선순위(믿고 가는 맛객 → 구독 → 취향 맞음) → 대표 맛객 점수 → 기록 수 → 가까운 곳 순이고,
 * 가까운 순은 거리만 봅니다(내 위치를 모르면 추천순). 같은 단계 안에서 거리를 먼저 보면 두 정렬이 똑같아 보여 점수·기록 수를 먼저 봅니다.
 */
export function sortPlaces(list: Place[], order: SortOrder, ctx: PlaceContext): Place[] {
  // 비교할 때마다 대표 맛객을 다시 고르지 않도록 장소마다 정렬 값을 한 번만 셉니다.
  const keys = new Map(
    list.map((place) => [
      place.id,
      {
        priority: priorityOf(place, ctx),
        leadScore: leadScoreOf(place, ctx),
        distance: distanceTo(place, ctx) ?? Number.POSITIVE_INFINITY,
      },
    ]),
  );
  const keyOf = (place: Place) => keys.get(place.id)!;
  return [...list].sort((leftPlace, rightPlace) => {
    const left = keyOf(leftPlace);
    const right = keyOf(rightPlace);
    if (order === "distance" && ctx.device) return left.distance - right.distance;
    return (
      left.priority - right.priority ||
      right.leadScore - left.leadScore ||
      rightPlace.recordCount - leftPlace.recordCount ||
      (ctx.device ? left.distance - right.distance : 0)
    );
  });
}

/** 카드에 대표로 보여 줄 맛객: 가장 믿는 맛객 → 구독한 맛객 → 취향이 가장 맞는 맛객 → 다른 맛객 → 나. */
export function leadTaster(place: Place, ctx: PlaceContext): Taster | undefined {
  const others = place.tasters.filter((taster) => !isMyTaster(taster));
  return (
    [...others].sort(compareByTrust).find(isTrustedTaster) ??
    others.find((taster) => ctx.subscriptions.has(taster.tasterId)) ??
    [...others]
      .sort((left, right) => ctx.matchOf(right) - ctx.matchOf(left))
      .find((taster) => ctx.matchOf(taster) > 0) ??
    others[0] ??
    place.tasters[0]
  );
}

/** 사전 순서의 태그 이름을 이 장소들에서 많이 쓰인 순으로 다시 놓습니다. 쓰인 수가 같으면 사전 순서를 지킵니다. */
export function sortByUsage(names: string[], places: Place[]): string[] {
  const counts = new Map<string, number>();
  places.flatMap(placeTags).forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));
  return [...names].sort((left, right) => (counts.get(right) ?? 0) - (counts.get(left) ?? 0));
}

/** 범위(상단 칩)를 뺀 세부 조건 수입니다. */
export function detailFilterCount(filters: DiscoverFilters): number {
  return (filters.cuisine ? 1 : 0) + filters.tags.length + filters.conditions.length;
}
