import { isSameKakaoPlace, type Place } from "../../models/place";
import type { Coordinates } from "../../utils/geo";
import {
  DETAIL_MAX,
  HEADLINE_MAX,
  REASON_MAX,
  REASON_MIN,
  isMenuStarted,
  splitReason,
  type MenuRow,
  type RecordStep,
} from "./recordModel";

type RecordCheckInput = {
  isEditing: boolean;
  /** 내가 기록한 장소(공개·비공개). 같은 가게를 새 기록으로 또 고르지 않게 확인합니다(공개 지도 목록은 비공개 기록이 빠짐). */
  myRecords: Place[];
  selectedPlace: KakaoPlaceResult | null;
  address: string;
  coordinates: Coordinates | null;
  hasSelectedLikedPlace: boolean;
  isVisitConfirmed: boolean;
  isBusy: boolean;
  photoCount: number;
  menus: MenuRow[];
  reason: string;
};

/** 단계별 필수값을 검사해 문제가 있으면 안내 문구를, 없으면 빈 문자열을 돌려줍니다. */
export function recordStepError(step: RecordStep, input: RecordCheckInput): string {
  if (step === "place") return placeStepError(input);
  if (step === "media") {
    if (input.isBusy) return "사진을 준비하고 있어요. 잠시만 기다려 주세요.";
    if (input.photoCount === 0) return "맛집 사진을 한 장 이상 등록해 주세요.";
    return menuStepError(input.menus);
  }
  if (step === "story") {
    if (input.reason.trim().length < REASON_MIN) return `추천 이유를 ${REASON_MIN}글자 이상 남겨주세요.`;
    // 한도를 줄이기 전에 쓴 기록을 고칠 때도 걸리도록 합친 길이뿐 아니라 칸마다 봅니다(recordModel HEADLINE_READ_MAX).
    const { headline, detail } = splitReason(input.reason);
    if (headline.length > HEADLINE_MAX) return `한 줄 추천은 ${HEADLINE_MAX}자까지 남길 수 있어요.`;
    if (detail.length > DETAIL_MAX || input.reason.length > REASON_MAX) {
      return `자세한 이야기는 ${DETAIL_MAX}자까지 남길 수 있어요.`;
    }
  }
  return "";
}

/**
 * 대표 메뉴는 적지 않아도 되지만, 메뉴명·가격·사진 중 하나라도 채운 줄은 셋 다 있어야 합니다(isMenuStarted).
 * 서버 MenuInput(이름·가격·사진 필수)과 같은 규칙이고, 화면은 MediaStep의 코랄 칸으로 빠진 곳을 미리 알립니다.
 */
function menuStepError(menus: MenuRow[]): string {
  for (const [index, menu] of menus.entries()) {
    if (!isMenuStarted(menu)) continue;
    const name = menu.name.trim();
    if (!name) return `${index + 1}번째 메뉴 이름을 적어 주세요. 메뉴는 이름·가격·사진을 함께 남겨요.`;
    if (!menu.price) return `‘${name}’ 메뉴 가격을 적어 주세요. 메뉴는 이름·가격·사진을 함께 남겨요.`;
    if (!menu.photo) return `‘${name}’ 메뉴 사진을 올려 주세요. 메뉴는 이름·가격·사진을 함께 남겨요.`;
  }
  return "";
}

function placeStepError({
  isEditing,
  myRecords,
  selectedPlace,
  address,
  coordinates,
  hasSelectedLikedPlace,
  isVisitConfirmed,
}: RecordCheckInput): string {
  if (!selectedPlace || !address.trim() || !coordinates) return "카카오 지도에서 실제 장소를 검색해 선택해 주세요.";
  if (!isEditing && myRecords.some((place) => isSameKakaoPlace(place, selectedPlace.id))) {
    return "이미 내 맛집으로 등록한 장소예요. 다른 카카오 장소를 선택해 주세요.";
  }
  if (hasSelectedLikedPlace && !isVisitConfirmed) {
    return "이 장소에 직접 방문한 뒤 기록하는 경우에만 내 맛집에서 전환할 수 있어요.";
  }
  return "";
}
