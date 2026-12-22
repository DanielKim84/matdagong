import { useRef } from "react";
import { useAppData } from "../app/AppData";
import { findKakaoPlace } from "../services/places";
import { prepareMapReturn } from "../utils/mapCamera";
import { openKakaoPlace } from "../screens/place/kakaoPlaceDetail";

/**
 * 맛다공 목록에 없는 카카오 가게를 여는 함수를 돌려줍니다(내 지도 장소 검색 MyPlacesScreen, 발견 검색 끝 DiscoverStoreResults).
 * 맛다공에 이미 있는지 서버에 먼저 묻고, 있으면 그 장소의 상세(다른 맛객 기록 · 하트 상태가 맞는 상세)로, 없거나 확인하지 못하면
 * 카카오 가게 상세(kakao:…)로 엽니다. 묻는 동안 다른 곳을 누르면 마지막 것만 엽니다. mapKey를 주면 카카오 상세에서 돌아올 때
 * 그 지도 자리를 되살립니다.
 */
export function useKakaoResultOpener(onOpenPlace: (place: { id: string }) => void, mapKey?: string) {
  const app = useAppData();
  const request = useRef(0);
  return async (result: KakaoPlaceResult, known?: { id: string }) => {
    // 이미 맛다공에서 찾은 가게(screens/me/myPlaceCollection useKakaoMatches)면 묻지 않고 바로 맛다공 상세로 엽니다.
    if (known) {
      request.current++;
      onOpenPlace(known);
      return;
    }
    const requestId = ++request.current;
    const found = await findKakaoPlace(app.accessToken, result.id).catch(() => null);
    if (requestId !== request.current) return;
    if (found) {
      onOpenPlace(found);
      return;
    }
    // 카카오 가게는 내 장소가 아니라 돌아와도 고른 카드는 없고, 지도 자리만 되살아납니다.
    if (mapKey) prepareMapReturn(mapKey, result.id);
    openKakaoPlace(result);
  };
}
