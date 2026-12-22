import type { PlaceSummary } from "../models/place";

/**
 * 최근에 목록에서 받은 장소 줄입니다. 맛집 상세 응답 전에 잠깐 그릴 장소(App의 activePlace)와 별로였어요의 거리 확인·하트 시트 제목
 * (app/useLikeChoice placeOf)이 찾습니다. 그동안은 앱이 내 장소를 모두 들고 있어 거기서 찾았는데(2026-12-22 점검 7번 전), 이제 목록을
 * 화면마다 나눠 받으므로 받은 줄만 기억해 둡니다. 화면 상태가 아니라 찾아보기용이라 바뀌어도 다시 그리지 않습니다.
 */
const MAX_PREVIEWS = 300;
const previews = new Map<string, PlaceSummary>();

/** 받은 장소 줄을 기억합니다. 오래된 것부터 MAX_PREVIEWS를 넘으면 지웁니다. */
export function rememberPlacePreviews(places: PlaceSummary[]) {
  places.forEach((place) => {
    previews.delete(place.id);
    previews.set(place.id, place);
  });
  while (previews.size > MAX_PREVIEWS) {
    const oldest = previews.keys().next().value;
    if (oldest === undefined) break;
    previews.delete(oldest);
  }
}

export function placePreviewOf(placeId: string | undefined): PlaceSummary | undefined {
  return placeId ? previews.get(placeId) : undefined;
}
