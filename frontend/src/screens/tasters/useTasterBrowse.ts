import { useCallback } from "react";
import { useCursorList } from "../../hooks/useCursorList";
import type { Taster } from "../../models/place";
import { getTasterBrowse, type TasterBrowseQuery } from "../../services/community";

/** 검색어를 치는 동안은 이만큼 멈춘 뒤에 묻습니다(글자마다 요청이 쏟아지지 않게, 발견 검색 useDiscoverList와 같은 값). */
const SEARCH_DEBOUNCE_MS = 250;

const tasterIdOf = (taster: Taster) => taster.tasterId;

/**
 * 맛객 탭 둘러보기·검색 목록을 서버에서 20명씩 이어 받습니다(커뮤니티 TasterController.browse, 2026-12-18 점검 1번). 서버가 조건
 * (추천/정렬·분야·지역·구독 여부·검색어)대로 거르고 줄 세우므로 화면은 받은 순서대로 그리고, 목록 끝(ListMore)에서 loadMore로 다음
 * 묶음을 붙입니다(hooks/useCursorList). "검색 결과 N명"은 서버가 센 totalCount입니다.
 * query가 null이면(내 주변인데 위치를 아직 모름 등) 묻지 않습니다. 조건이 바뀌면 처음 묶음부터 다시 받고, 받는 중이던 응답은 버립니다.
 * 받은 맛객은 onReceived로 넘겨 받아 둔 프로필(app/useTasterProfiles)에도 담습니다(눌러서 연 프로필·구독 시트가 바로 보이게).
 */
export function useTasterBrowse(
  accessToken: string,
  query: Omit<TasterBrowseQuery, "cursor"> | null,
  onReceived: (tasters: Taster[]) => void,
) {
  const key = query ? JSON.stringify(query) : "";
  const fetchPage = useCallback(
    (cursor: string | null, signal?: AbortSignal) =>
      getTasterBrowse(accessToken, { ...(JSON.parse(key) as TasterBrowseQuery), cursor: cursor ?? undefined }, signal),
    [accessToken, key],
  );
  const list = useCursorList({
    key,
    fetchPage,
    idOf: tasterIdOf,
    debounceMs: query?.query ? SEARCH_DEBOUNCE_MS : 0,
    onReceived,
  });

  return {
    items: list.items,
    totalCount: list.first?.totalCount ?? 0,
    /** 큰 추천 카드에 둘 맛객(아직 구독하지 않은 맛객 가운데 맨 앞). 검색이거나 없으면 null */
    featured: list.first?.featured ?? null,
    /** 아직 받기 전이면 true로 두어 지역 고르기의 여행·드라이브가 깜빡 사라지지 않게 합니다. */
    hasTravelers: list.first?.hasTravelers ?? list.previous?.hasTravelers ?? true,
    status: list.status,
    hasMore: list.hasMore,
    isLoadingMore: list.isLoadingMore,
    loadMore: list.loadMore,
    retry: list.retry,
  };
}
