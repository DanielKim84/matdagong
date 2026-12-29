import { go } from "../app/navigation";
import { prepareMapReturn } from "../utils/mapCamera";
import type { useListSheet } from "./useListSheet";

/**
 * 발견 · 내 지도에서 마커와 목록 줄을 누를 때의 같은 규칙입니다: 처음 누르면 그 맛집을 고르고(지도가 그곳으로 옮겨지고 목록 맨 위에
 * 연한 코랄로 보임), 고른 곳을 한 번 더 누르면 맛집 상세로 갑니다. 목록을 올려 둔 채 줄을 누르면 판을 내려 지도가 보이게 합니다.
 * 상세로 갈 때는 돌아올 지도 자리와 고른 곳을 남깁니다(utils/mapCamera, mapKey는 MapCanvas cameraKey와 같은 값).
 */
export function useMapPlaceSelect({
  mapKey,
  focusedId,
  onFocus,
  listSheet,
  keepsMapReturn = true,
}: {
  mapKey: "discover" | "mymap";
  focusedId: string | null;
  onFocus: (placeId: string) => void;
  listSheet: Pick<ReturnType<typeof useListSheet>, "state" | "setState">;
  /** 돌아올 지도 자리를 남길지. 지도가 안 보일 때(발견 검색 결과 목록)는 남기지 않아 돌아와도 같은 목록을 봅니다. */
  keepsMapReturn?: boolean;
}) {
  function openPlace(place: { id: string }) {
    if (keepsMapReturn) prepareMapReturn(mapKey, place.id);
    go("place", place.id);
  }
  /** 마커: 이미 고른 마커를 다시 누르면 상세로, 처음 누르면 그 장소 카드를 보여 줍니다. */
  function selectFromMap(placeId: string) {
    if (focusedId === placeId) openPlace({ id: placeId });
    else onFocus(placeId);
  }
  /** 목록 줄: 처음 누르면 지도를 그곳으로 옮기고(판을 올려 뒀으면 내려서 지도가 보이게), 한 번 더 누르면 상세로 갑니다. */
  function selectFromList(place: { id: string }) {
    if (focusedId === place.id && listSheet.state === "peek") {
      openPlace(place);
      return;
    }
    onFocus(place.id);
    listSheet.setState("peek");
  }
  return { openPlace, selectFromMap, selectFromList };
}
