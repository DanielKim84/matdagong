import { useCallback, useEffect, useRef, useState } from "react";
import { appendPage, type CursorPage } from "../utils/cursorPage";

/** 검색어를 치는 동안은 이만큼 멈춘 뒤에 묻습니다(글자마다 요청이 쏟아지지 않게). 발견 검색과 맛객 탭 검색이 debounceMs로 넘깁니다. */
export const SEARCH_DEBOUNCE_MS = 250;

type CursorListStatus = "loading" | "failed" | "loaded";

/**
 * 서버가 조건대로 거르고 줄 세워 20개씩 나눠 주는 목록을 받습니다(맛객 탭 둘러보기 useTasterBrowse, 발견 목록 useDiscoverList, 맛객 추천
 * 맛집 useTasterPlaces, 내 장소 목록 useMyPlaceList, 내가 구독한 맛객 useSubscribedList, 피드 기록(10개씩)·스토리 줄 screens/feed/useFeedItems). 화면은 받은 순서대로 그리고, 목록 끝(ListMore)에서 loadMore로 다음 묶음을 붙입니다.
 *
 * - key가 바뀌면(조건이 바뀜) 처음 묶음부터 다시 받고, 받는 중이던 응답은 버립니다. key가 빈 문자열이면 묻지 않습니다.
 * - fetchPage는 cursor(첫 묶음은 null)로 한 묶음을 받습니다. 같은 key 동안 같은 조건으로 받아야 합니다(key에 조건을 다 담음).
 * - 첫 묶음에만 오는 값(전체 수 등)은 page로 그대로 돌려줍니다(첫 묶음 응답). 다음 묶음은 items만 붙입니다.
 * - debounceMs만큼 멈춘 뒤 묻습니다(검색어를 치거나 지도를 끄는 동안 요청이 쏟아지지 않게).
 * - 첫 묶음을 못 받으면 status가 "failed"(화면이 실패 안내와 "다시 불러오기" retry), 다음 묶음을 못 받으면 isMoreFailed입니다.
 * - update로 받아 둔 목록과 첫 묶음 값을 고칩니다(내 장소 목록이 바뀐 한 줄만 고칠 때, hooks/useMyPlaceList).
 */
export function useCursorList<T, P extends CursorPage<T>>({
  key,
  fetchPage,
  idOf,
  debounceMs = 0,
  onReceived,
}: {
  key: string;
  fetchPage: (cursor: string | null, signal?: AbortSignal) => Promise<P>;
  idOf: (item: T) => string;
  debounceMs?: number;
  onReceived?: (items: T[]) => void;
}) {
  const [page, setPage] = useState<{
    key: string;
    first: P | null;
    items: T[];
    nextCursor: string | null;
    status: CursorListStatus;
  } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  // 다음 묶음 받기가 실패한 조건(key)입니다. 조건이 바뀌거나 다시 받으면 풀립니다.
  const [moreFailedKey, setMoreFailedKey] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const keyRef = useRef(key);
  keyRef.current = key;
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const onReceivedRef = useRef(onReceived);
  onReceivedRef.current = onReceived;

  useEffect(() => {
    if (!key) return;
    setMoreFailedKey(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      fetchRef
        .current(null, controller.signal)
        .then((first) => {
          if (controller.signal.aborted) return;
          setPage({ key, first, items: first.items, nextCursor: first.nextCursor, status: "loaded" });
          onReceivedRef.current?.(first.items);
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setPage((current) => ({
              key,
              first: current?.first ?? null,
              items: current?.items ?? [],
              nextCursor: null,
              status: "failed",
            }));
        });
    }, debounceMs);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [key, round, debounceMs]);

  const current = page?.key === key ? page : null;
  const nextCursor = current?.status === "loaded" ? current.nextCursor : null;

  /**
   * 목록 끝의 더 보기: 다음 묶음을 받아 뒤에 붙입니다. 받는 중에 조건이 바뀌었으면 버리고, 실패하면 isMoreFailed로 알려 목록 끝
   * (ListMore isFailed)이 "더 불러오지 못했어요 · 다시 불러오기"를 그립니다(저절로 다시 받지 않고, 누르면 다시 받음).
   */
  const loadMore = useCallback(() => {
    if (!nextCursor || isLoadingMore) return;
    const requestedKey = key;
    setIsLoadingMore(true);
    setMoreFailedKey(null);
    fetchRef
      .current(nextCursor)
      .then((next) => {
        if (keyRef.current !== requestedKey) return;
        setPage((shown) => {
          if (shown?.key !== requestedKey || shown.nextCursor !== nextCursor) return shown;
          return { ...shown, ...appendPage(shown, next, idOf) };
        });
        onReceivedRef.current?.(next.items);
      })
      .catch(() => {
        if (keyRef.current === requestedKey) setMoreFailedKey(requestedKey);
      })
      .finally(() => setIsLoadingMore(false));
  }, [key, nextCursor, isLoadingMore, idOf]);

  /** 지금 조건으로 받아 둔 목록·첫 묶음 값을 고칩니다. 아직 받지 못했거나 조건이 바뀌었으면 그대로 둡니다. */
  const update = useCallback(
    (change: (shown: { first: P | null; items: T[]; hasMore: boolean }) => { first: P | null; items: T[] }) => {
      setPage((shown) => {
        if (!shown || shown.key !== keyRef.current || shown.status !== "loaded") return shown;
        return { ...shown, ...change({ first: shown.first, items: shown.items, hasMore: !!shown.nextCursor }) };
      });
    },
    [],
  );

  return {
    items: current?.items ?? [],
    /** 지금 조건의 첫 묶음 응답(전체 수처럼 첫 묶음에만 오는 값). 아직 못 받았으면 null */
    first: current?.first ?? null,
    /** 조건이 바뀌어 다시 받는 동안 보여 줄 이전 조건의 첫 묶음(검색 결과가 비었다 차는 깜빡임을 줄임). */
    previous: page?.first ?? null,
    /** 조건이 바뀌어 다시 받는 동안의 이전 조건 목록(지도를 옮기는 동안 발견 목록이 비었다 차지 않게) */
    previousItems: page?.items ?? [],
    status: current?.status ?? ("loading" as CursorListStatus),
    hasMore: !!nextCursor,
    isLoadingMore,
    /** 다음 묶음을 못 받았는지(목록 끝 ListMore의 isFailed) */
    isMoreFailed: moreFailedKey === key,
    loadMore,
    retry: () => setRound((value) => value + 1),
    update,
  };
}
