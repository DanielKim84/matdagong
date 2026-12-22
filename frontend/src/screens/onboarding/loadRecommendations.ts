import { getTasterBrowse } from "../../services/community";
import type { Taster } from "../../models/place";

/** 가입 단계에서 서버 목록(취향 태그, 추천 맛객)을 받는 상태입니다. */
export type LoadState = "loading" | "ready" | "error";

/**
 * 가입 3단계(SignupMatchStep)의 추천 맛객 한 줄. reason은 왜 추천했는지입니다:
 * taste는 내가 고른 취향과 겹치는 맛객(취향 %), popular는 취향이 없거나 모자라 채운 많이 찾는 맛객(구독자·기록 많은 순)입니다.
 * recordCount는 서버가 센 공개 기록 수입니다. 다녀온 맛집은 프로필 보기 시트(TasterPreviewSheet)를 열 때 그 맛객 것만 받습니다.
 */
export type Recommendation = { taster: Taster; recordCount: number; reason: "taste" | "popular" };

/** 가입 때 보여 줄 추천 맛객 수입니다. 고르기 쉽게 한 화면 안팎으로 둡니다. */
const RECOMMEND_LIMIT = 5;

/**
 * 공개 기록이 있는 맛객 중에서 추천합니다. 취향이 겹치는 맛객을 취향 % 순으로 먼저 넣고, 모자라면(취향을 안 골랐거나 겹치는 맛객이
 * 적으면) 구독자가 많은 → 기록이 많은 맛객으로 채웁니다. 구독 여부·믿고 가는 맛객은 보지 않습니다(피드 추천과 다른 규칙).
 * 맛객 탭 추천순 첫 묶음(서버가 거르고 줄 세움, 커뮤니티 TasterService.browse)의 앞 몇 명을 그대로 씁니다. 추천순은 믿고 가는 등급 →
 * 쌓인 신뢰 → 취향 % → 구독자 → 기록 순인데, 신뢰는 함께 다녀온 맛집이 운영 기준 수만큼 있어야 생기고 막 가입한 계정엔 기록이 없어
 * 앞의 두 칸이 모두 같으므로, 실제 순서는 취향 % → 구독자 → 기록이 됩니다.
 */
export async function loadRecommendations(accessToken: string): Promise<Recommendation[]> {
  const page = await getTasterBrowse(accessToken, { sort: "TASTE", focus: "ALL", scope: "ALL", subscription: "ALL" });
  return page.items.slice(0, RECOMMEND_LIMIT).map((taster) => ({
    taster,
    recordCount: taster.publicRecordCount ?? 0,
    reason: (taster.matchScore ?? 0) > 0 ? "taste" : "popular",
  }));
}
