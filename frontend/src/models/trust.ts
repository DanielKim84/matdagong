import type { Taster } from "./place";

/**
 * 같은 맛집 경험으로 쌓인 맛객 신뢰 등급입니다(커뮤니티 모듈 TasteTrust가 계산). 등급은 잘게 나누지 않습니다.
 * 함께 다녀온 맛집이 10곳 미만이면 LEARNING, 80% 이상이면 믿고 가는 맛객(TRUSTED), 10% 미만이면 입맛이 다른 편입니다.
 */
export type TrustLevel = "LEARNING" | "NORMAL" | "TRUSTED" | "DIFFERENT";

export type TrustTaster = Pick<Taster, "trustScore" | "trustLevel" | "matchScore">;

/** 지도 핀 별 표식과 목록 앞자리에 쓰는 '믿고 가는 맛객'(신뢰 80% 이상, 함께 다녀온 맛집 10곳 이상)인지 확인합니다. */
export function isTrustedTaster(taster: TrustTaster): boolean {
  return taster.trustLevel === "TRUSTED";
}

/** 믿고 가는 맛객 → 신뢰 % → 취향 % 순으로 비교합니다. 정렬 비교 함수에 그대로 씁니다. */
export function compareByTrust(left: TrustTaster, right: TrustTaster): number {
  return (
    Number(isTrustedTaster(right)) - Number(isTrustedTaster(left)) ||
    (right.trustScore ?? -1) - (left.trustScore ?? -1) ||
    (right.matchScore ?? 0) - (left.matchScore ?? 0)
  );
}

/**
 * 맛객 추천·검색 목록(보드 08-01·08-02)이 이름 아래·옆에 쓰는 "취향 N%"입니다. 프로필 취향이 겹치지 않으면 빈 문자열입니다.
 * 신뢰 %는 맛객 프로필(08-03)과 맛집 상세에서 TasteScore로 나란히 보여 줍니다.
 */
export function matchScoreLabel(taster: TrustTaster): string {
  return taster.matchScore ? `취향 ${taster.matchScore}%` : "";
}
