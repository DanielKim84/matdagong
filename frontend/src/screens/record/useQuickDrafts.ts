import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import type { MyPlaceQuery, QuickPlaceDraft } from "../../services/places";

/** 기록하기 1단계 "빠른 저장한 곳 이어서 쓰기" 목록입니다(서버 목록 종류 DRAFTS). */
const DRAFTS_QUERY: MyPlaceQuery = { kind: "DRAFTS" };

/**
 * 빠른 저장한 곳(다녀온 곳 가운데 빠른 저장이 있는 곳)을 서버가 빠른 저장한 때 최신순으로 20곳씩 나눠 주는 대로 받습니다
 * (서버 MyPlaceService.list DRAFTS, 2026-12-22 점검 7번 전에는 한 번에 모두 받음). isEnabled가 아니면(기록 수정) 받지 않습니다.
 * total은 펼치기 버튼의 수(첫 묶음의 전체 수)입니다.
 */
export function useQuickDrafts({ isEnabled }: { isEnabled: boolean }) {
  const list = useMyPlaceList(isEnabled ? DRAFTS_QUERY : null);
  const drafts = list.items.flatMap((item): QuickPlaceDraft[] => (item.draft ? [item.draft] : []));
  return {
    drafts,
    total: list.first?.totalCount ?? drafts.length,
    hasMore: list.hasMore,
    isLoadingMore: list.isLoadingMore,
    isMoreFailed: list.isMoreFailed,
    loadMore: list.loadMore,
  };
}
