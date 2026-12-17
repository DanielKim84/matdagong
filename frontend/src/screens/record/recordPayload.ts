import type { TasteTag } from "../../models/community";
import { KAKAO_PROVIDER_CODE, type NewPlace, type RecommendedMenu } from "../../models/place";
import type { Coordinates } from "../../utils/geo";
import { isMenuStarted, type MenuRow } from "./recordModel";

type RecordPayloadInput = {
  selectedPlace: KakaoPlaceResult;
  coordinates: Coordinates;
  name: string;
  address: string;
  reason: string;
  menus: MenuRow[];
  tags: string[];
  tasteTags: TasteTag[];
  visitConditions: string[];
  photos: string[];
  visibility: NewPlace["visibility"];
};

/** 채운 메뉴 줄만 남기고(빈 줄은 빼고), 콤마를 지운 가격을 숫자로 바꿉니다. 채운 줄은 menuStepError가 셋 다 있는지 이미 봤습니다. */
function recommendedMenus(menus: MenuRow[]): RecommendedMenu[] {
  return menus.filter(isMenuStarted).map((item) => ({
    name: item.name.trim(),
    price: Number(item.price.replaceAll(",", "")),
    photo: item.photo ?? "",
  }));
}

/** 기록하기 입력을 서버에 보낼 새 기록으로 만듭니다. */
export function buildNewPlace(input: RecordPayloadInput): NewPlace {
  const { selectedPlace, tasteTags } = input;
  // 분류는 서버가 태그 사전에서 찾습니다. 사전에서 빠진 이름(오래 보관한 입력)은 서버가 거부하므로 보내지 않습니다.
  const tags = input.tags.filter((tag) => tasteTags.some((item) => item.name === tag && item.tagGroup !== "VISIT"));
  return {
    providerCode: KAKAO_PROVIDER_CODE,
    providerPlaceId: selectedPlace.id,
    roadAddress: selectedPlace.road_address_name || undefined,
    lotAddress: selectedPlace.address_name || undefined,
    providerPhone: selectedPlace.phone || undefined,
    providerUrl: selectedPlace.place_url || undefined,
    name: input.name.trim(),
    // 분류는 카카오가 준 글자("음식점 > 한식 > 국밥") 그대로 저장하고, 화면에서만 mainCategory·shortCategory로 줄여 보여 줍니다.
    category: selectedPlace.category_name || "음식점",
    address: input.address.trim(),
    ...input.coordinates,
    reason: input.reason.trim(),
    menus: recommendedMenus(input.menus),
    tags,
    visitConditions: input.visitConditions,
    photos: input.photos,
    visibility: input.visibility,
  };
}
