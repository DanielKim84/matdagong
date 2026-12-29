import type { PlaceSummary } from "../models/place";
import { tasterQuote } from "../models/recordReason";

/**
 * 사진 목록 줄의 한마디(보드의 “반찬까지 정갈해서 또 가고 싶은 곳이에요.”)입니다. 발견·내 지도 목록이 함께 씁니다.
 * 내 기록이 있으면 내 기록, 없으면 서버가 고른 대표 맛객 기록(lead)의 한 줄 추천(models/recordReason의 tasterQuote, 나 탭 카드와 같은 규칙)을
 * 따옴표로 한 줄 보여 주고, 이유가 없으면 누구의 기록인지 한 줄로 알립니다.
 */
export default function PlaceQuote({ place }: { place: Pick<PlaceSummary, "lead" | "mine"> }) {
  const record = place.mine ?? place.lead;
  if (!record) return null;
  const headline = tasterQuote(record);
  if (headline) return <q className="r-place-card__note">{headline}</q>;
  return <span className="r-place-card__note">{place.mine ? "내 기록" : `${record.tasterName}님의 기록`}</span>;
}
