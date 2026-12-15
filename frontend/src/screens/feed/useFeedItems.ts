import { useCallback, useEffect, useRef, useState } from "react";
import { FEED_PAGE_SIZE } from "../../hooks/useListPage";
import { getFeedPage, getStoryItems, type FeedItem } from "../../services/places";
import { DAY_MS } from "../../utils/format";
import { STORY_WINDOW_DAYS } from "./feedRecords";

type FeedLoadStatus = "loading" | "failed" | "loaded";

/**
 * 피드 기록을 서버에서 FEED_PAGE_SIZE씩 이어 받습니다(장소 모듈 PlaceBrowseService.feed, 2026-12-14 모든 장소를 받아 화면에서
 * 펼치던 것을 나눔). tasterIds가 null이면 모든 맛객(전체 탭), 배열이면 그 맛객들(구독 탭)입니다. enabled가 false면(구독 목록을
 * 아직 모름) 받지 않고 불러오는 중으로 둡니다. 맛객 목록이 바뀌면 처음 묶음부터 다시 받습니다.
 */
export function useFeedPages(accessToken: string, tasterIds: string[] | null, enabled: boolean) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [status, setStatus] = useState<FeedLoadStatus>("loading");
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [round, setRound] = useState(0);
  // 맛객 목록은 그릴 때마다 새 배열이라 글자로 바꿔 비교합니다(같은 구독이면 다시 받지 않음).
  const key = tasterIds ? tasterIds.join(",") : "*";
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setStatus("loading");
    setItems([]);
    setNextBefore(null);
    getFeedPage(
      accessToken,
      { tasterIds: key === "*" ? undefined : key ? key.split(",") : [], limit: FEED_PAGE_SIZE },
      controller.signal,
    )
      .then((page) => {
        setItems(page.items);
        setNextBefore(page.nextBefore);
        setStatus("loaded");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [accessToken, key, enabled, round]);

  /** 목록 끝의 더 보기: 다음 묶음을 받아 뒤에 붙입니다. 받는 중에 맛객 목록이 바뀌었으면 버립니다. */
  const loadMore = useCallback(() => {
    if (!nextBefore || isLoadingMore) return;
    const requestedKey = key;
    setIsLoadingMore(true);
    getFeedPage(accessToken, {
      tasterIds: key === "*" ? undefined : key ? key.split(",") : [],
      before: nextBefore,
      limit: FEED_PAGE_SIZE,
    })
      .then((page) => {
        if (keyRef.current !== requestedKey) return;
        setItems((current) => [...current, ...page.items]);
        setNextBefore(page.nextBefore);
      })
      .catch(() => {
        // 더 보기가 실패하면 버튼이 그대로 남아 다시 누를 수 있습니다.
      })
      .finally(() => setIsLoadingMore(false));
  }, [accessToken, key, nextBefore, isLoadingMore]);

  return { items, hasMore: !!nextBefore, status, isLoadingMore, loadMore, retry: () => setRound((r) => r + 1) };
}

/**
 * 구독한 맛객 스토리 재료(맛객마다 최근 STORY_WINDOW_DAYS일 기록과 가장 최근 몇 개)를 받습니다(PlaceBrowseService.stories).
 * 구독 목록이 바뀌면 다시 받습니다. 실패하면 스토리 링만 기록 없이 보입니다(누르면 프로필로 감).
 */
export function useStoryItems(accessToken: string, tasterIds: string[]) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const key = tasterIds.join(",");

  useEffect(() => {
    if (!key) {
      setItems([]);
      return;
    }
    const controller = new AbortController();
    const since = new Date(Date.now() - STORY_WINDOW_DAYS * DAY_MS).toISOString();
    getStoryItems(accessToken, key.split(","), since, controller.signal)
      .then(setItems)
      .catch(() => {
        if (!controller.signal.aborted) setItems([]);
      });
    return () => controller.abort();
  }, [accessToken, key]);

  return items;
}
