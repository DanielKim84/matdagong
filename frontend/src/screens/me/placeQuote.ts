import { isMyTaster, placeNeighborhood, type Place } from "../../models/place";
import { formatDistance, mainCategory } from "../../utils/format";
import { distanceMeters, type Coordinates } from "../../utils/geo";
import { splitReason } from "../record/recordModel";

/** 내 장소 줄에 붙이는 한 줄 인용(보드 13-02·14-02)입니다. 내 기록이 있으면 내 것, 없으면 첫 맛객 기록의 한 줄 추천입니다. */
export function placeQuote(place: Place): string {
  const note = (place.tasters.find(isMyTaster) ?? place.tasters[0])?.note.trim() ?? "";
  return splitReason(note).headline || note;
}

/**
 * 내 장소 줄의 "분류 · 거리 · 동네"(보드 13-02·14-02)입니다. 거리는 위치 권한이 이미 있을 때(position)만 넣습니다.
 * 가볼 곳·내 기록·최근 본 곳·별로였던 곳·기록 달력이 같은 순서를 씁니다(화면마다 순서가 달라지지 않게 한 곳에서 만듦).
 */
export function placeRowMeta(
  place: Pick<Place, "category" | "lotAddress" | "address" | "latitude" | "longitude">,
  position?: Coordinates | null,
): string {
  return [
    mainCategory(place.category),
    position ? formatDistance(distanceMeters(position, place)) : "",
    placeNeighborhood(place),
  ]
    .filter(Boolean)
    .join(" · ");
}
