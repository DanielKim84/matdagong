import type { IconName } from "../components/Icon";
import type { ServerPlaceCategory } from "../services/places";

/**
 * 내 지도·나 탭·내 맛집 모음·가게 목록(기록하기·빠른 저장·장소 검색)이 함께 쓰는 내 장소 갈래 이름·아이콘과 안내 문구입니다.
 * 어느 장소가 어느 갈래인지는 서버가 정해 보냅니다(장소 모듈 MyPlaceService). 내 지도 칩·정렬·마커처럼 내 지도에만 쓰는 값은
 * screens/mymap/myMapModel에 둡니다.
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
 * 세 갈래의 아이콘(가볼 곳 하트 · 다녀온 곳 발바닥 · 내 기록 연필)입니다. 내 지도 칩·수 칸, 나 탭 숫자 칸, 내 맛집 모음이 같이
 * 쓰고, 가볼 곳·다녀온 곳 지도 기호 마커(components/mapMarkerArt.ts의 SYMBOL_GLYPHS)도 같은 그림입니다.
 */
export const MY_PLACE_CATEGORY_ICONS: Record<MyPlaceCategory, IconName> = {
  record: "record-pencil",
  visited: "paw",
  wish: "heart",
};

/** 서버 갈래 이름(RECORD · VISITED · WISH)을 화면 갈래 이름으로 바꿉니다. */
export function categoryOfServer(category: ServerPlaceCategory): MyPlaceCategory {
  if (category === "RECORD") return "record";
  return category === "VISITED" ? "visited" : "wish";
}

/** 내 장소(목록·수·표시 ID)를 받지 못했을 때의 제목입니다(내 지도 · 장소 검색 · 내 맛집 모음 · 앱 시작 안내, 서버 요청 기본 문구). */
export const MY_PLACES_LOAD_FAILED_TITLE = "내 장소를 불러오지 못했어요";
/** 내 장소가 하나도 없을 때의 제목입니다(내 지도 · 장소 검색). */
export const MY_PLACES_EMPTY_TITLE = "아직 내 지도에 표시할 곳이 없어요";
