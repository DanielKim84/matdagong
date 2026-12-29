import { go } from "../../app/navigation";
import type { GroupTone } from "../../components/GroupIcon";
import type { MyMapScopeQuery } from "../../services/places";
import type { MapKind } from "../../models/place";
import { MY_PLACE_CATEGORY_LABELS, type MyPlaceCategory } from "../../models/myPlace";
import type { SortOrder } from "../../models/map";

/** 내 지도(MyMapScreen)에만 쓰는 범위 칩·정렬·마커 값입니다. 갈래 이름·아이콘은 models/myPlace에 있습니다. */

/** 갈래 목록 화면으로 갑니다: 가볼 곳·내 기록은 내 맛집 모음(#saved/wish|record), 다녀온 곳은 나 탭의 기록할 곳(#drafts). */
export function openCategoryList(category: MyPlaceCategory) {
  if (category === "visited") go("drafts");
  else go("saved", category);
}
/**
 * 내 지도 목록 판의 정렬 두 칸입니다(components/SortToggle). 기본은 내 기록 → 다녀온 곳 → 가볼 곳 순에 갈래마다 최근 것부터(서버
 * MyPlaceService.list), 가까운순은 갈래와 상관없이 내 위치에서 가까운 곳부터입니다(2026-12-28: 보드 적용 때 빠진 정렬을 되살림).
 */
export const MY_MAP_SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "priority", label: "내 기록 먼저" },
  { value: "distance", label: "가까운순" },
];

/** 범위 칩 아이콘 색입니다(지도 마커 · 아래 세 칸과 같은 색: 가볼 곳 코랄 · 다녀온 곳 탠저린 · 내 기록 스카이). 그림은 MY_PLACE_CATEGORY_ICONS입니다. */
export const MY_PLACE_CATEGORY_TONES: Record<MyPlaceCategory, GroupTone> = {
  record: "shared",
  visited: "visited",
  wish: "brand",
};

/** 위쪽 칩의 범위입니다. 전체 또는 세 갈래 중 하나입니다. */
export type MyMapScope = "all" | MyPlaceCategory;
/** 내 지도 장소의 종류입니다. 마커 종류(MapKind)와 같은 이름을 씁니다. */
type MyMapKind = Extract<MapKind, "own" | "visited" | "liked">;

export const MY_MAP_SCOPES: { value: MyMapScope; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "wish", label: MY_PLACE_CATEGORY_LABELS.wish },
  { value: "visited", label: MY_PLACE_CATEGORY_LABELS.visited },
  { value: "record", label: MY_PLACE_CATEGORY_LABELS.record },
];

/** 범위 칩을 서버 범위(MyMapScopeQuery)로 바꿉니다. */
export function serverScopeOf(scope: MyMapScope): MyMapScopeQuery {
  if (scope === "all") return "ALL";
  return scope === "record" ? "RECORD" : scope === "visited" ? "VISITED" : "WISH";
}

/** 갈래의 지도 마커 종류입니다(내 기록 내 얼굴 핀 · 다녀온 곳 발바닥 · 가볼 곳 하트). */
export function markerKindOf(category: MyPlaceCategory): MyMapKind {
  if (category === "record") return "own";
  return category === "visited" ? "visited" : "liked";
}
