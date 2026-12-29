import { go } from "../../app/navigation";
import type { IconName } from "../../components/Icon";
import type { MapKind } from "../../models/place";
import type { MyMapScopeQuery, ServerPlaceCategory } from "../../services/places";
import type { SortOrder } from "../discover/discoverModel";

/**
 * 내 지도(MyMapScreen)·나 탭·내 맛집 모음이 함께 쓰는 내 장소 갈래 이름·아이콘·색입니다.
 * 내 지도에는 나와 관련된 곳만 둡니다: 내 기록(공개·나만 보기), 다녀온 곳(빠른 저장·기록한 적 있는 곳), 가볼 곳(하트).
 * 어느 장소가 어느 갈래인지는 서버가 정해 보냅니다(장소 모듈 MyPlaceService, 2026-12-22 점검 7번).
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
/**
 * 내 지도 목록 판의 정렬 두 칸입니다(discover/SortToggle). 기본은 내 기록 → 다녀온 곳 → 가볼 곳 순에 갈래마다 최근 것부터(서버
 * MyPlaceService.list), 가까운 순은 갈래와 상관없이 내 위치에서 가까운 곳부터입니다(2026-12-28: 보드 적용 때 빠진 정렬을 되살림).
 */
export const MY_MAP_SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "priority", label: "내 기록 먼저" },
  { value: "distance", label: "가까운 순" },
];

/** 위쪽 칩의 범위입니다. 전체 또는 세 갈래 중 하나입니다. */
export type MyMapScope = "all" | MyPlaceCategory;
/** 내 지도 장소의 종류입니다. 마커 종류(MapKind)와 같은 이름을 씁니다. */
export type MyMapKind = Extract<MapKind, "own" | "visited" | "liked">;

export const MY_MAP_SCOPES: { value: MyMapScope; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "wish", label: MY_PLACE_CATEGORY_LABELS.wish },
  { value: "visited", label: MY_PLACE_CATEGORY_LABELS.visited },
  { value: "record", label: MY_PLACE_CATEGORY_LABELS.record },
];

/** 서버 갈래 이름(RECORD · VISITED · WISH)을 화면 갈래 이름으로 바꿉니다. */
export function categoryOfServer(category: ServerPlaceCategory): MyPlaceCategory {
  if (category === "RECORD") return "record";
  return category === "VISITED" ? "visited" : "wish";
}

/** 범위 칩을 서버 범위(MyMapScope)로 바꿉니다. */
export function serverScopeOf(scope: MyMapScope): MyMapScopeQuery {
  if (scope === "all") return "ALL";
  return scope === "record" ? "RECORD" : scope === "visited" ? "VISITED" : "WISH";
}

/** 갈래의 지도 마커 종류입니다(내 기록 내 얼굴 핀 · 다녀온 곳 발바닥 · 가볼 곳 하트). */
export function markerKindOf(category: MyPlaceCategory): MyMapKind {
  if (category === "record") return "own";
  return category === "visited" ? "visited" : "liked";
}
