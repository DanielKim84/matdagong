import { isMyTaster, type Place, type Taster } from "../../models/place";
import { splitReason } from "../record/recordModel";

/**
 * 목록 줄의 한마디로 쓰는 그 기록의 한 줄 추천(추천 이유 첫 줄)입니다. 없으면 빈 문자열입니다.
 * 누구의 기록을 쓸지는 부르는 쪽이 정합니다: 나 탭·장소 검색은 placeQuote(내 기록 먼저), 발견·내 지도 카드는 대표 맛객
 * (discover/PlaceQuote, leadTaster·myLeadTaster). 한마디를 고르는 규칙은 이 함수 하나로 둡니다.
 */
export function tasterQuote(taster?: Taster): string {
  return splitReason(taster?.note.trim() ?? "").headline;
}

/** 내 장소 줄에 붙이는 한 줄 인용(보드 13-02·14-02)입니다. 내 기록이 있으면 내 것, 없으면 첫 맛객 기록의 한 줄 추천입니다. */
export function placeQuote(place: Place): string {
  return tasterQuote(place.tasters.find(isMyTaster) ?? place.tasters[0]);
}
