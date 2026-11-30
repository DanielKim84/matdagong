import { go } from "../../app/navigation";
import type { IconName } from "../../components/Icon";
import { isMyTaster, isSameKakaoPlace, type MapKind, type Place, type Taster } from "../../models/place";
import { leadTaster, type PlaceContext } from "../discover/discoverModel";

/**
 * 내 지도(MyMapScreen)에 올릴 장소 계산입니다. React 없이 장소 목록만 다룹니다.
 * 내 지도에는 나와 관련된 곳만 둡니다: 내 기록(공개·나만 보기), 다녀온 곳(빠른 저장·기록한 적 있는 곳), 가볼 곳(하트).
 * 화면에서는 이것을 세 갈래(MyPlaceCategory)로만 부릅니다. 내 맛집 모음(me/myPlaceCollection)·나 탭도 같은 이름과 색을 씁니다.
 */

/**
 * 화면에서 부르는 내 장소의 세 갈래입니다(내 지도 칩·수·목록 이름표, 나 탭 숫자 칸이 같음). 다녀온 곳은 하나도 빠짐없이
 * 한 갈래에만 들어갑니다(2026-11-27 나 탭 개편: 겹치던 "가본 곳" 모음을 없앰).
 * - record 내 기록: 내가 기록을 남긴 곳(공개 · 나만 보기). 색은 --shared-*(파랑).
 * - visited 다녀온 곳: 다녀왔지만 아직 기록을 안 쓴 곳(빠른 저장한 곳 · 기록을 지운 곳). 색은 --visited-*(주황).
 *   목록은 나 탭의 "기록할 곳"(#drafts, 할 일 목록)이고, 별로였던 곳은 지도에서 빠져 별로였던 곳 화면에만 있습니다.
 * - wish 가볼 곳: 하트로 저장한 곳. 코랄.
 */
export type MyPlaceCategory = "record" | "visited" | "wish";
export const MY_PLACE_CATEGORY_LABELS: Record<MyPlaceCategory, string> = {
  record: "내 기록",
  visited: "다녀온 곳",
  wish: "가볼 곳",
};
/**
 * 세 갈래의 아이콘(가볼 곳 하트 · 다녀온 곳 발바닥 · 내 기록 연필)입니다. 내 지도 수 칸, 나 탭 숫자 칸, 내 맛집 모음이 같이
 * 쓰고, 가볼 곳·다녀온 곳 지도 기호 마커(components/mapMarkerArt.ts의 SYMBOL_GLYPHS)도 같은 그림입니다.
 */
export const MY_PLACE_CATEGORY_ICONS: Record<MyPlaceCategory, IconName> = {
  record: "record-pencil",
  visited: "paw",
  wish: "heart",
};
/** 갈래 목록 화면으로 갑니다: 가볼 곳·내 기록은 내 맛집 모음(#saved/wish|record), 다녀온 곳은 나 탭의 기록할 곳(#drafts). */
export function openCategoryList(category: MyPlaceCategory) {
  if (category === "visited") go("drafts");
  else go("saved", category);
}
/** 위쪽 칩의 범위입니다. 전체 또는 세 갈래 중 하나입니다. */
export type MyMapScope = "all" | MyPlaceCategory;
/** 내 지도 장소의 종류입니다. 마커 종류(MapKind)와 같은 이름을 씁니다. */
export type MyMapKind = Extract<MapKind, "own" | "visited" | "liked">;
type MyMapPlace = { place: Place; kind: MyMapKind };
/** 나눌 재료입니다. knownPlaces는 다녀온 곳·하트의 장소 정보를 찾을 이미 받아 둔 장소 목록입니다. */
export type MyPlaceSources = {
  myRecords: Place[];
  knownPlaces: Place[];
  likedPlaceIds: string[];
  visitedPlaceIds: string[];
};

/** 내 기록이 있는 곳은 내 기록을, 아니면 발견처럼 믿을 만한 맛객의 기록을 카드·목록의 대표로 보여 줍니다. */
export function myLeadTaster(place: Place, ctx: PlaceContext): Taster | undefined {
  return place.tasters.find(isMyTaster) ?? leadTaster(place, ctx);
}

export const MY_MAP_SCOPES: { value: MyMapScope; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "wish", label: MY_PLACE_CATEGORY_LABELS.wish },
  { value: "visited", label: MY_PLACE_CATEGORY_LABELS.visited },
  { value: "record", label: MY_PLACE_CATEGORY_LABELS.record },
];

/** 장소 하나가 세 갈래 중 어디인지: 내 기록(공개·나만 보기)은 내 기록, 기록 없이 다녀온 곳은 다녀온 곳, 하트는 가볼 곳입니다. */
export function categoryOf(entry: { place: Place; kind: MyMapKind }): MyPlaceCategory {
  if (entry.kind === "liked") return "wish";
  return entry.kind === "own" ? "record" : "visited";
}

/**
 * 내 기록이 있는 곳은 내 기록으로, 나머지는 다녀온 곳 → 가볼 곳 순서로 나눕니다(다녀온 곳에 하트가 있어도 다녀온 곳).
 * 장소 정보를 knownPlaces에서 찾지 못한 곳은 빼고, 다음 목록을 받을 때 나타납니다.
 */
export function myMapPlaces({ myRecords, knownPlaces, likedPlaceIds, visitedPlaceIds }: MyPlaceSources): MyMapPlace[] {
  const entries = new Map<string, MyMapPlace>();
  myRecords.forEach((place) => entries.set(place.id, { place, kind: "own" }));
  const byId = new Map(knownPlaces.map((place) => [place.id, place]));
  const add = (id: string, kind: MyMapKind) => {
    const place = byId.get(id);
    if (place && !entries.has(id)) entries.set(id, { place, kind });
  };
  visitedPlaceIds.forEach((id) => add(id, "visited"));
  likedPlaceIds.forEach((id) => add(id, "liked"));
  return [...entries.values()];
}

/** 위쪽 범위 칩(전체 또는 한 갈래)에 드는 장소인지 봅니다. */
export function isInScope(entry: MyMapPlace, scope: MyMapScope): boolean {
  return scope === "all" || categoryOf(entry) === scope;
}

/** 같은 카카오 가게가 맛다공에 이미 있으면 그 장소입니다(맛객 기록이 있으면 그 기록을 보여 주는 상세로 잇기 위해). */
export function knownPlaceOf(result: KakaoPlaceResult, knownPlaces: Place[]): Place | undefined {
  return knownPlaces.find((place) => isSameKakaoPlace(place, result.id));
}
