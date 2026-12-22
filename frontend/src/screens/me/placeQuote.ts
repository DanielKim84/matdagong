import type { PlaceSummary, RecordSummary } from "../../models/place";
import { splitReason } from "../record/recordModel";

/**
 * 목록 줄의 한마디로 쓰는 그 기록의 한 줄 추천(추천 이유 첫 줄)입니다. 없으면 빈 문자열입니다.
 * 누구의 기록을 쓸지는 부르는 쪽이 정합니다: 목록 줄은 placeQuote·discover/PlaceQuote(내 기록 먼저, 없으면 서버가 고른 대표 기록),
 * 피드·스토리는 그 카드의 기록. 한마디를 고르는 규칙은 이 함수 하나로 둡니다.
 */
export function tasterQuote(record?: Pick<RecordSummary, "note"> | null): string {
  return splitReason(record?.note.trim() ?? "").headline;
}

/** 내 장소 줄에 붙이는 한 줄 인용(보드 13-02·14-02)입니다. 내 기록이 있으면 내 것, 없으면 대표 맛객 기록의 한 줄 추천입니다. */
export function placeQuote(place: Pick<PlaceSummary, "lead" | "mine">): string {
  return tasterQuote(place.mine ?? place.lead);
}
