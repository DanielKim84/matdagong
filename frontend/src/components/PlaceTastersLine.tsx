import { isMyTaster, type Place, type Taster } from "../models/place";
import { compareByTrust } from "../models/trust";
import TasteScore from "./TasteScore";

/**
 * 장소 카드 4줄의 "이 가게를 기록한 맛객"입니다: "맛객 민지 외 2명"(대표 맛객 이름, 길면 …)과 그 맛객의 점수 칩 하나(TasteScore isCompact,
 * 맛객 카드와 같은 신뢰 초록 · 취향 노랑). 발견·내 지도 목록, 가볼 곳, 최근 본 곳이 함께 씁니다(2026-12-03 사용자 결정: 4줄이 비어 있던
 * 장소 카드에 같은 정보를). 대표는 lead를 주면 그 맛객(발견·내 지도는 한마디와 같은 사람), 없으면 신뢰 순 첫 맛객입니다.
 * 내 기록만 있는 가게는 다른 맛객이 없어 그리지 않습니다.
 */
export default function PlaceTastersLine({ place, lead }: { place: Place; lead?: Taster }) {
  const others = place.tasters.filter((taster) => !isMyTaster(taster));
  const first = lead && !isMyTaster(lead) ? lead : [...others].sort(compareByTrust)[0];
  if (!first) return null;
  const rest = others.length - 1;
  return (
    <span className="r-place-tasters">
      <span className="r-place-tasters__names">
        {first.tasterName}
        {rest > 0 && ` 외 ${rest}명`}
      </span>
      <TasteScore taster={first} isCompact />
    </span>
  );
}
