import type { PlaceSummary, RecordSummary } from "./place";

/**
 * 추천 이유는 한 필드로 저장합니다. 첫 줄을 한 줄 추천, 나머지를 자세한 이야기로 나눠 보여 줍니다. 한 줄 추천은 꼭 남기고
 * 30자까지라 첫 줄이 늘 한 줄 추천입니다.
 */
export function splitReason(reason: string): { headline: string; detail: string } {
  const [first = "", ...rest] = reason.split("\n");
  return { headline: first, detail: rest.join("\n").replace(/^\n+/, "") };
}

/** 한 줄 요약과 이야기를 서버가 받는 추천 이유 하나로 잇습니다(splitReason의 반대, 기록하기 4단계). */
export function joinReason(headline: string, detail: string): string {
  return [headline.trim(), detail.trim()].filter(Boolean).join("\n");
}

/**
 * 목록 줄의 한마디로 쓰는 그 기록의 한 줄 추천(추천 이유 첫 줄)입니다. 없으면 빈 문자열입니다.
 * 누구의 기록을 쓸지는 부르는 쪽이 정합니다: 목록 줄은 placeQuote·components/PlaceQuote(내 기록 먼저, 없으면 서버가 고른 대표 기록),
 * 피드·기록 달력·맛객 추천 맛집은 그 카드의 기록. 한마디를 고르는 규칙은 이 함수 하나로 둡니다.
 */
export function tasterQuote(record?: Pick<RecordSummary, "note"> | null): string {
  return splitReason(record?.note.trim() ?? "").headline;
}

/** 내 장소 줄에 붙이는 한 줄 인용(보드 13-02·14-02)입니다. 내 기록이 있으면 내 것, 없으면 대표 맛객 기록의 한 줄 추천입니다. */
export function placeQuote(place: Pick<PlaceSummary, "lead" | "mine">): string {
  return tasterQuote(place.mine ?? place.lead);
}
