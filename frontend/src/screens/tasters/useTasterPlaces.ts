import { useCallback } from "react";
import { useCursorList } from "../../hooks/useCursorList";
import type { PlaceSummary } from "../../models/place";
import { getTasterPlaces } from "../../services/places";
import type { CursorPage } from "../../utils/cursorPage";

const placeIdOf = (place: PlaceSummary) => place.id;

/**
 * 그 맛객이 공개로 기록한 장소를 최신순으로 20곳씩 이어 받습니다(장소 모듈 PlaceBrowseService.byTaster, 2026-12-22 점검 6번: 한 번에
 * 다 받던 것을 나눔). 줄의 lead가 그 맛객의 기록입니다. 맛객 프로필·추천 맛객 미리 보기가 씁니다. tasterId가 null이면(내 프로필 등)
 * 받지 않습니다. 토큰이 빈 값이면(로그인 없이 보기, app/GuestApp) 로그인 없이 여는 공개 주소로 받습니다(services/places).
 * 전체 수는 목록이 아니라 맛객 프로필의 공개 기록 수(Taster.publicRecordCount)로 보여 줍니다.
 */
export function useTasterPlaces(accessToken: string, tasterId: string | null) {
  const fetchPage = useCallback(
    (cursor: string | null, signal?: AbortSignal) => getTasterPlaces(accessToken, tasterId ?? "", cursor, signal),
    [accessToken, tasterId],
  );
  const list = useCursorList<PlaceSummary, CursorPage<PlaceSummary>>({
    key: tasterId ? `${accessToken ? "app" : "public"}|${tasterId}` : "",
    fetchPage,
    idOf: placeIdOf,
  });
  return {
    places: list.items,
    status: list.status,
    hasMore: list.hasMore,
    isLoadingMore: list.isLoadingMore,
    isMoreFailed: list.isMoreFailed,
    loadMore: list.loadMore,
    retry: list.retry,
  };
}
