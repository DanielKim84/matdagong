import type { Taster } from "./place";

/**
 * 같은 맛집 경험으로 쌓인 맛객 신뢰 등급입니다(커뮤니티 모듈 TasterQuery가 계산해 보냄). 등급은 잘게 나누지 않습니다.
 * 함께 다녀온 맛집이 기준(관리자 운영 설정, 처음 값 5곳)보다 적으면 LEARNING, 기준 %(처음 80%) 이상이면 믿고 가는 맛객(TRUSTED),
 * 기준 %(처음 10%) 미만이면 입맛이 다른 편입니다. 화면은 숫자 기준을 갖지 않고 서버가 정한 등급만 봅니다.
 */
export type TrustLevel = "LEARNING" | "NORMAL" | "TRUSTED" | "DIFFERENT";

/**
 * 맛객 프로필 "나와의 비교" 상자에 쓰는 신뢰 등급 이름과 한 줄 설명입니다. 아직 흔들리는 신뢰(LEARNING, hasSettledTrust가 아님)는
 * 어디서나 숨기므로 두지 않고, 보통 등급은 이름표 없이 설명만 둡니다.
 */
export const TRUST_LEVEL_GUIDE: Partial<Record<TrustLevel, { label?: string; hint: string }>> = {
  TRUSTED: { label: "믿고 가는 맛객", hint: "이 맛객이 기록한 곳이라면 믿고 가도 좋아요." },
  NORMAL: { hint: "같은 맛집을 다녀온 경험을 견줘 신뢰를 계산했어요." },
  DIFFERENT: { label: "입맛이 다른 편", hint: "같은 맛집에서 입맛이 엇갈린 적이 많았어요." },
};

export type TrustTaster = Pick<Taster, "trustScore" | "trustLevel" | "matchScore">;

/** '믿고 가는 맛객'(서버가 운영 설정 기준으로 정한 TRUSTED)인지 확인합니다. 지도 핀 별 표식은 서버가 정해 보냅니다(DiscoverPin.trusted). */
function isTrustedTaster(taster: TrustTaster): boolean {
  return taster.trustLevel === "TRUSTED";
}

/**
 * 함께 다녀온 맛집이 기준만큼(운영 설정 TRUST_MIN_SHARED_PLACES, 처음 값 5곳) 쌓여 믿을 만한 신뢰 %인지(LEARNING이 아님) 확인합니다.
 * 한두 곳만 겹치면 0%·100%처럼 크게 흔들려 목록 점수와 순서에는 쓰지 않습니다(2026-12-02 사용자 결정). 서버 맛객 탭 추천순
 * (TasterQuery SETTLED_TRUST)도 같은 기준입니다.
 */
export function hasSettledTrust(taster: TrustTaster): boolean {
  return taster.trustScore != null && taster.trustLevel != null && taster.trustLevel !== "LEARNING";
}

/**
 * 믿고 가는 맛객 → 쌓인 신뢰 %(hasSettledTrust) → 취향 % 순으로 비교하고, 입맛이 다른 편(DIFFERENT)은 맨 뒤로 보냅니다.
 * 정렬 비교 함수에 그대로 씁니다(맛집 상세 기록 순서·맛객 목록 시트). 맛객 탭 추천순은 커뮤니티 TasterService.browse가, 발견 대표 맛객·지도 핀
 * 얼굴은 장소 모듈 TasterAffinity가 서버에서 정합니다.
 * 입맛 다름도 신뢰 %(운영 설정 기준 미만)가 쌓인 값이라, 그대로 두면 아직 신뢰가 없는 "취향 86%" 맛객보다 앞에 섰습니다(2026-12-10 사용자 결정).
 */
export function compareByTrust(left: TrustTaster, right: TrustTaster): number {
  const tierOf = (taster: TrustTaster) => (isTrustedTaster(taster) ? 2 : taster.trustLevel === "DIFFERENT" ? 0 : 1);
  const trustOf = (taster: TrustTaster) => (hasSettledTrust(taster) ? (taster.trustScore ?? -1) : -1);
  return (
    tierOf(right) - tierOf(left) || trustOf(right) - trustOf(left) || (right.matchScore ?? 0) - (left.matchScore ?? 0)
  );
}

/**
 * 자리가 좁아 점수를 하나만 보여 줄 때(맛객 목록 줄·큰 추천 카드, 보드 08-01·08-02)의 점수입니다. 함께 다녀온 곳이 기준만큼
 * 쌓인 신뢰(hasSettledTrust)면 신뢰, 아니면 겹치는 취향이 있을 때 취향, 둘 다 없으면 null입니다. 정렬(compareByTrust)도 같은 기준이라
 * 목록 순서와 보이는 점수가 어긋나지 않습니다. 맛집 상세는 TasteScore로, 맛객 프로필(08-03)은 숫자 칸(나와 취향 · 신뢰)으로 둘을 나란히 보여 줍니다.
 */
export function primaryScore(taster: TrustTaster): "trust" | "taste" | null {
  if (hasSettledTrust(taster)) return "trust";
  return taster.matchScore ? "taste" : null;
}
