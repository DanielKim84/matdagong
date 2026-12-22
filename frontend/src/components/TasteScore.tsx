import { hasSettledTrust, primaryScore, type TrustTaster } from "../models/trust";
import Icon from "./Icon";

/**
 * 맛객 옆 신뢰·취향 칩입니다. 같은 맛집 경험이 있으면 초록 "신뢰 N%"(인증 표시), 프로필 취향이 겹치면 노란 "취향 N%"를
 * 나란히 둡니다. 화면마다 같은 모양을 쓰도록 이 부품 하나로만 그립니다.
 * 신뢰 칩은 믿고 가는 맛객이든 보통이든 같은 초록이고(2026-12-03: 믿고 가는 맛객만 진한 초록이라 같은 신뢰 칩끼리 색이 달랐음,
 * 믿고 가는 맛객은 지도 핀 별 표식이 알려 줌), 입맛이 다른 편(DIFFERENT)은 % 없이 회색 "입맛 다름"입니다(2026-12-04: "신뢰 0%"는
 * 그 맛객을 깎아내리는 숫자처럼 읽혀서, 경험이 계속 엇갈렸다는 뜻만 알림). 취향 칩은 노랑입니다.
 * 보여 줄 값이 없으면 그리지 않습니다. 함께 다녀온 곳이 기준(운영 설정, 처음 값 5곳)이 안 돼 아직 흔들리는 신뢰 %(hasSettledTrust가 아님)는 어디서나 숨깁니다 —
 * 맛객 목록은 "취향 86%"인데 맛집 상세만 "신뢰 25%"로 달라 보이지 않게(2026-12-11, 맛객 프로필 숫자 칸과 같은 기준).
 * isCompact면 primaryScore대로 신뢰가 있을 때 신뢰 칩 하나, 없으면 취향 칩 하나만 작게 그립니다(자리가 좁은 맛객 목록 줄, 보드 08-01·08-02).
 */
export default function TasteScore({ taster, isCompact = false }: { taster: TrustTaster; isCompact?: boolean }) {
  const hasTrust = hasSettledTrust(taster);
  const hasTaste = !!taster.matchScore && !(isCompact && primaryScore(taster) === "trust");
  const isDifferent = taster.trustLevel === "DIFFERENT";
  if (!hasTrust && !hasTaste) return null;
  return (
    <span className={`r-scores ${isCompact ? "r-scores--compact" : ""}`}>
      {hasTrust && (
        <span className={`r-match r-match--trust ${isDifferent ? "is-different" : ""}`}>
          {isDifferent ? (
            "입맛 다름"
          ) : (
            <>
              <Icon name="seal-check" />
              신뢰 {taster.trustScore}%
            </>
          )}
        </span>
      )}
      {hasTaste && <span className="r-match r-match--taste">취향 {taster.matchScore}%</span>}
    </span>
  );
}
