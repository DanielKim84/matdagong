import { useAppData } from "../app/AppData";
import type { PlaceSummary } from "../models/place";
import TasteScore from "./TasteScore";

/**
 * 장소 카드 4줄의 "이 가게를 기록한 맛객"입니다: "맛객 민지 외 2명"(대표 맛객 이름, 길면 …)과 그 맛객의 점수 칩 하나(TasteScore isCompact,
 * 맛객 카드와 같은 신뢰 초록 · 취향 노랑). 발견·내 지도 목록, 가볼 곳, 최근 본 곳이 함께 씁니다(2026-12-03 사용자 결정: 4줄이 비어 있던
 * 장소 카드에 같은 정보를). 대표 맛객과 수는 서버가 정해 보냅니다(목록 줄 lead·recordCount, 장소 모듈 TasterAffinity.leadOrder). 이름·점수는
 * 받아 둔 맛객 프로필(tasterById)로 채우고, 아직 받지 못했으면 기록에 남은 이름만 보입니다. 다른 맛객 기록이 없으면 그리지 않습니다.
 */
export default function PlaceTastersLine({ place }: { place: Pick<PlaceSummary, "lead" | "recordCount"> }) {
  const { tasterById } = useAppData();
  const lead = place.lead;
  if (!lead) return null;
  const profile = tasterById.get(lead.tasterId);
  const rest = place.recordCount - 1;
  return (
    <span className="r-place-tasters">
      <span className="r-place-tasters__names">
        {profile?.tasterName ?? lead.tasterName}
        {rest > 0 && ` 외 ${rest}명`}
      </span>
      {profile && <TasteScore taster={profile} isCompact />}
    </span>
  );
}
