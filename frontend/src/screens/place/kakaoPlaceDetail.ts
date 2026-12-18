/**
 * 내 지도 장소 검색이나 발견 검색 끝 "맛객 기록 없는 가게"에서 고른 가게 중 맛다공에 아직 없는 카카오 가게를
 * 상세(#place/kakao:<카카오 ID>)로 엽니다. 맛다공에 이미 있는지는 여는 쪽(hooks/useKakaoResultOpener)이 서버에 먼저 묻습니다.
 * 가게 정보는 카카오 검색 결과 그대로이고, 새로 고쳐도 열리도록 탭 저장소에 둡니다(서버에는 이 ID의 장소가 없음).
 * 하트(가볼 곳 저장)를 누르면 그때 맛다공 장소로 저장하고 진짜 장소 ID의 상세로 바꿉니다.
 */
import { go } from "../../app/navigation";
import { KAKAO_PROVIDER_CODE, type Place } from "../../models/place";
import { kakaoPlaceAddress, kakaoPlaceCoordinates } from "../../utils/geo";
import { isKakaoPlace, readStorageJson, STORAGE_KEYS, writeStorageJson } from "../../utils/storage";

/** 맛다공에 없는 카카오 가게 상세 ID 앞에 붙입니다. */
const KAKAO_PLACE_ID_PREFIX = "kakao:";

/** 상세 주소의 ID가 맛다공에 없는 카카오 가게(kakao:<카카오 ID>)인지 봅니다. 그런 ID는 서버에 묻지 않습니다. */
export function isKakaoOnlyPlaceId(id: string | undefined): boolean {
  return !!id?.startsWith(KAKAO_PLACE_ID_PREFIX);
}

/** 카카오 검색 결과를 탭 저장소에 두고 그 가게의 상세를 엽니다. */
export function openKakaoPlace(result: KakaoPlaceResult) {
  writeStorageJson(STORAGE_KEYS.kakaoPlaceDetail, result, "session");
  go("place", `${KAKAO_PLACE_ID_PREFIX}${result.id}`);
}

/** 상세 주소의 카카오 가게를 장소 모양으로 돌려줍니다. 탭 저장소에 둔 가게가 아니면(다른 가게·손상된 값) null입니다. */
export function kakaoPlaceForRoute(id: string): Place | null {
  const value = readStorageJson(STORAGE_KEYS.kakaoPlaceDetail, "session");
  if (!isKakaoPlace(value)) return null;
  return `${KAKAO_PLACE_ID_PREFIX}${value.id}` === id ? placeFromKakao(value) : null;
}

/** 기록이 없는 장소로 그립니다(recordCount 0, tasters 없음). */
function placeFromKakao(result: KakaoPlaceResult): Place {
  return {
    id: `${KAKAO_PLACE_ID_PREFIX}${result.id}`,
    providerCode: KAKAO_PROVIDER_CODE,
    providerPlaceId: result.id,
    name: result.place_name,
    // 저장된 가게처럼 카카오 분류 글자 그대로 둡니다(화면은 mainCategory·shortCategory로 줄여 보여 줌).
    category: result.category_name,
    address: kakaoPlaceAddress(result),
    roadAddress: result.road_address_name || null,
    lotAddress: result.address_name || null,
    providerPhone: result.phone || null,
    providerUrl: result.place_url || null,
    ...kakaoPlaceCoordinates(result),
    recordCount: 0,
    tasters: [],
  };
}
