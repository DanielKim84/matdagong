import { isMyTaster, type Place } from "../../models/place";
import { splitReason } from "../record/recordModel";

/** 내 장소 줄에 붙이는 한 줄 인용(보드 13-02·14-02)입니다. 내 기록이 있으면 내 것, 없으면 첫 맛객 기록의 한 줄 추천입니다. */
export function placeQuote(place: Place): string {
  const note = (place.tasters.find(isMyTaster) ?? place.tasters[0])?.note.trim() ?? "";
  return splitReason(note).headline || note;
}
