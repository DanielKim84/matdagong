import type { FoodKind } from "../../models/tasteTags";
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
/** 메뉴 가격 상한(원)입니다. 장소 모듈 PlaceRecordModels.MenuInput의 price @Max(10_000_000)와 같은 값이라 함께 바꿉니다. */
const MENU_PRICE_MAX = 10_000_000;
/**
 * 추천 이유 첫 줄(한 줄 추천) 길이입니다. 맛집 상세·피드에서 굵게 두 줄 안에 들어가도록 30자입니다(2026-11-30, 전에는 60자).
 * 서버도 첫 줄 길이를 봅니다(PlaceRecordContentWriter.validate). 입력 칸 maxLength로 막아 따로 검사하지 않습니다.
 */
export const HEADLINE_MAX = 30;
/**
 * 자세한 이야기 길이입니다(보드 300자). 한 줄 추천과 따로 세어 한 줄 추천을 써도 줄지 않습니다. 저장하는 추천 이유 전체는
 * 30 + 줄바꿈 + 300 = 331자로, 서버 CreatePlaceRecordRequest.reason @Size(max = 331) · DB restaurant_records.reason
 * VARCHAR(331)(V30)과 같습니다.
 */
export const DETAIL_MAX = 300;
/**
 * 한 줄 추천의 최소 길이입니다. 한 줄 추천은 꼭 남깁니다(목록 카드 · 피드 · 맛집 상세가 한 줄 추천을 따옴표로 보여 주고,
 * 비워 두면 이야기 첫 줄이 한 줄 추천으로 읽히기 때문, 2026-12-11 사용자 결정). 서버 CreatePlaceRecordRequest.reason
 * @Size(min = 5)와 같은 값이고, 서버는 첫 줄 길이(HEADLINE_MAX)도 따로 봅니다(PlaceRecordService).
 */
export const HEADLINE_MIN = 5;

export type RecordStep = "place" | "media" | "taste" | "story" | "review";
export type MenuRow = { name: string; price: string; photo?: string };

export const NEW_RECORD_STEPS: RecordStep[] = ["place", "media", "taste", "story", "review"];
export const EDIT_RECORD_STEPS: RecordStep[] = ["media", "taste", "story", "review"];
/** 저장하기 전에 다시 검사하는 단계(확인 단계는 입력이 없음) */
export const VALIDATED_STEPS: RecordStep[] = ["place", "media", "taste", "story"];

export function emptyMenu(): MenuRow {
  return { name: "", price: "" };
}

/** 메뉴명·가격·사진 중 하나라도 채운 줄입니다. 이런 줄은 셋 다 있어야 저장합니다(recordValidation menuStepError, 서버 MenuInput). */
export function isMenuStarted(menu: MenuRow): boolean {
  return !!(menu.name.trim() || menu.price || menu.photo);
}

/**
 * 추천 이유는 한 필드로 저장합니다. 첫 줄을 한 줄 추천, 나머지를 자세한 이야기로 나눠 보여 줍니다. 한 줄 추천은 꼭 남기고
 * 30자까지라 첫 줄이 늘 한 줄 추천입니다(옛 60자 기록은 V30에서 맞춤).
 */
export function splitReason(reason: string): { headline: string; detail: string } {
  const [first = "", ...rest] = reason.split("\n");
  return { headline: first, detail: rest.join("\n").replace(/^\n+/, "") };
}

/** 확인·완료 화면 장소 카드의 "분류 · 동네" 한 줄입니다(보드 12-01·12-02). 동은 지번 주소(lotAddress)에서 찾습니다. */
export function recordPlaceMeta(categoryName: string | undefined, address: string, lotAddress?: string | null): string {
  return [shortCategory(categoryName ?? ""), placeNeighborhood({ address, lotAddress: lotAddress ?? null })]
    .filter(Boolean)
    .join(" · ");
}

/** 한 줄 요약과 이야기를 서버가 받는 추천 이유 하나로 잇습니다(splitReason의 반대). */
export function joinReason(headline: string, detail: string): string {
  return [headline.trim(), detail.trim()].filter(Boolean).join("\n");
}

/**
 * 가격 입력 칸에 천 단위 구분을 보여 줍니다. 저장할 때 콤마를 지워 숫자로 바꿉니다.
 * MENU_PRICE_MAX보다 큰 값은 상한으로 바꿔, 저장할 때 서버 검증(MenuInput.price @Max)에 걸리지 않게 합니다.
 */
export function formatPriceInput(value: string): string {
  const digits = value.replace(/\D/g, "");
  const capped = digits && Number(digits) > MENU_PRICE_MAX ? String(MENU_PRICE_MAX) : digits;
  return capped.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 수정할 기록의 추천 메뉴를 입력 줄로 바꿉니다. 메뉴가 없으면 빈 줄 하나입니다. */
export function menuRowsFromRecord(record?: Taster): MenuRow[] {
  const rows = (record?.menus ?? []).map((menu) => ({
    name: menu.name,
    price: formatNumber(menu.price),
    // 서버는 사진 없는 메뉴에 null을 보내고, 기록 폼의 메뉴 줄은 사진이 없으면 값을 두지 않습니다.
    photo: menu.photo ?? undefined,
  }));
  return rows.length ? rows : [emptyMenu()];
}

/**
 * 기록하기 3단계에서 보여 줄 태그 묶음의 가게 종류(식당·카페)입니다. 가게 분류만 봅니다: 카페 계열이면(models/place의
 * isCafeCategory, 빠른 장소 기록의 그림·맛객 분야 표시와 같은 기준) 카페·디저트, 아니면 음식 종류·맛 묶음의 식당입니다.
 * 내 분야로 정하던 것은 분야 고르기를 없애며 뺐습니다(2026-12-11).
 */
export function initialFoodKind(category: string | undefined): FoodKind {
  return isCafeCategory(category) ? "CAFE_DESSERT" : "RESTAURANT";
}
