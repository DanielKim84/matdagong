import type { FoodFocus } from "../../models/community";
import { isCafeCategory, placeNeighborhood, type Taster } from "../../models/place";
import { formatNumber, shortCategory } from "../../utils/format";

/** 기록하기(RecordFlow) 단계·입력 한도와 입력 값 변환입니다. 단계 컴포넌트와 입력 훅이 함께 씁니다. */

// 사진·메뉴 수, 메뉴 이름·추천 이유 길이는 장소 모듈 PlaceRecordModels(CreatePlaceRecordRequest·MenuInput)의 검증과
// 같은 값입니다. 사진·메뉴 수는 입력 보관(services/registerDraft.ts)도 맞춥니다. 함께 바꿉니다.
export const MAX_PHOTOS = 10;
export const MAX_MENUS = 5;
/** 매장 이용 정보는 한 기록에 이만큼까지 고릅니다(보드 11-03 "1 / 5", 서버 PlaceRecordModels도 5). 프로필의 피하고 싶은 조건 한도(10)와는 따로입니다. */
export const MAX_VISIT_CONDITIONS = 5;
export const MENU_NAME_MAX = 30;
/** 추천 이유 첫 줄(한 줄 요약) 길이입니다. 화면에서만 나눠 쓰고 서버는 추천 이유 전체(REASON_MAX)만 봅니다. */
export const HEADLINE_MAX = 60;
export const REASON_MIN = 5;
export const REASON_MAX = 500;

export type RecordStep = "place" | "media" | "taste" | "story" | "review";
export type FoodKind = "RESTAURANT" | "CAFE_DESSERT";
export type MenuRow = { name: string; price: string; photo?: string };

export const NEW_RECORD_STEPS: RecordStep[] = ["place", "media", "taste", "story", "review"];
export const EDIT_RECORD_STEPS: RecordStep[] = ["media", "taste", "story", "review"];
/** 저장하기 전에 다시 검사하는 단계(확인 단계는 입력이 없음) */
export const VALIDATED_STEPS: RecordStep[] = ["place", "media", "taste", "story"];

export function emptyMenu(): MenuRow {
  return { name: "", price: "" };
}

/** 추천 이유는 한 필드로 저장합니다. 첫 줄을 한 줄 추천, 나머지를 자세한 이야기로 나눠 보여 줍니다. */
export function splitReason(reason: string): { headline: string; detail: string } {
  const [first = "", ...rest] = reason.split("\n");
  if (first.length > HEADLINE_MAX) return { headline: "", detail: reason };
  return { headline: first, detail: rest.join("\n").replace(/^\n+/, "") };
}

/** 확인·완료 화면에 크게 보여 줄 한 줄 추천입니다. 한 줄 추천이 비었으면 추천 이유의 첫 줄을 씁니다. */
export function summaryHeadline(headline: string, reason: string): string {
  return headline.trim() || reason.split("\n")[0] || "";
}

/** 확인·완료 화면 장소 카드의 "분류 · 동네" 한 줄입니다(보드 12-01·12-02). */
export function recordPlaceMeta(categoryName: string | undefined, address: string): string {
  return [shortCategory(categoryName ?? ""), placeNeighborhood({ address, lotAddress: null })]
    .filter(Boolean)
    .join(" · ");
}

/** 한 줄 요약과 이야기를 서버가 받는 추천 이유 하나로 잇습니다(splitReason의 반대). */
export function joinReason(headline: string, detail: string): string {
  return [headline.trim(), detail.trim()].filter(Boolean).join("\n");
}

/** 가격 입력 칸에 천 단위 구분을 보여 줍니다. 저장할 때 콤마를 지워 숫자로 바꿉니다. */
export function formatPriceInput(value: string): string {
  return value.replace(/\D/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 수정할 기록의 추천 메뉴를 입력 줄로 바꿉니다. 메뉴가 없으면 빈 줄 하나입니다. */
export function menuRowsFromRecord(record?: Taster): MenuRow[] {
  const rows = (record?.menus ?? []).map((menu) => ({
    name: menu.name,
    price: menu.price != null ? formatNumber(menu.price) : "",
    photo: menu.photo,
  }));
  return rows.length ? rows : [emptyMenu()];
}

/**
 * 기록하기 3단계에서 보여 줄 분야(식당·카페)입니다. 가게 분류가 카페 계열이거나(models/place의 isCafeCategory, 빠른 장소
 * 기록의 그림과 같은 기준) 내 프로필 분야가 카페·디저트면 카페·디저트, 아니면 식당입니다.
 */
export function initialFoodKind(category: string | undefined, defaultFocus: FoodFocus): FoodKind {
  return isCafeCategory(category) || defaultFocus === "CAFE_DESSERT" ? "CAFE_DESSERT" : "RESTAURANT";
}
