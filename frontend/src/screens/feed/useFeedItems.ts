import { useCallback, useRef } from "react";
import { useCursorList } from "../../hooks/useCursorList";
import { getFeedPage, getStoryPage, markStorySeen, type FeedScope, type StoryGroupItem } from "../../services/places";
import type { PlaceSummary } from "../../models/place";

/** 피드 카드는 같은 장소라도 맛객마다 따로 생기므로 장소와 맛객으로 가립니다(feedRecords feedRecordsOf의 key와 같음). */
const feedItemIdOf = (item: PlaceSummary) => `${item.id}:${item.lead?.tasterId ?? ""}`;
const storyTasterIdOf = (item: StoryGroupItem) => item.tasterId;

/**
 * 피드 기록을 서버가 최신순으로 나눠 주는 대로 받습니다(장소 모듈 PlaceBrowseService.feed, hooks/useCursorList). 한 묶음 수(10개, 사진이
 * 큰 카드)와 "구독" 갈래의 구독 맛객은 서버가 정합니다(2026-12-22: 그동안 화면이 구독 ID를 최대 1000개 본문에 담아 보냄).
 * subscriptionKey는 구독 ID 묶음이 바뀐 것을 알리는 값으로(보내지 않음), 바뀌면 구독 갈래를 첫 묶음부터 다시 받습니다. enabled가
 * false면(구독 갈래인데 구독 ID 묶음을 아직 모름) 받지 않고 불러오는 중으로 둡니다.
 */
export function useFeedPages(accessToken: string, scope: FeedScope, subscriptionKey: string, enabled: boolean) {
  return useCursorList({
    key: enabled ? (scope === "SUBSCRIBED" ? `SUBSCRIBED:${subscriptionKey}` : scope) : "",
    fetchPage: (cursor, signal) => getFeedPage(accessToken, scope, cursor, signal),
    idOf: feedItemIdOf,
  });
}

/**
 * 피드 스토리 줄을 서버가 구독한 맛객 20명씩 줄 세워 주는 대로 받습니다(PlaceBrowseService.stories: 안 본 새 기록이 있는 맛객 먼저, 넘겨
 * 볼 기록도 서버가 고름). 가로 줄 끝에 닿거나 스토리 뷰어가 받은 맛객 끝에 닿으면 loadMore로 다음 묶음을 붙입니다. subscriptionKey가
 * 빈 문자열이면(구독 없음·구독 ID 묶음을 아직 모름) 묻지 않고, 바뀌면 첫 묶음부터 다시 받습니다. 실패하면(status "failed") 피드가 줄
 * 자리에 "다시 불러오기"를 둡니다.
 *
 * 스토리 뷰어가 띄운 기록은 markSeen으로 서버에 남기고(본 기록은 서버 story_seen_records에 있음), 뷰어를 닫으면 refreshAfterSeen으로
 * 남기기가 끝난 뒤 첫 묶음부터 다시 받아 링 색·순서를 맞춥니다(그동안은 화면이 본 기록을 브라우저에 두고 바로 다시 줄 세움). 다시
 * 받는 동안에는 앞 목록을 그대로 보여 줍니다.
 */
export function useStoryGroups(accessToken: string, subscriptionKey: string) {
  const list = useCursorList({
    key: subscriptionKey ? `stories:${subscriptionKey}` : "",
    fetchPage: (cursor, signal) => getStoryPage(accessToken, cursor, signal),
    idOf: storyTasterIdOf,
  });
  const pending = useRef<Promise<unknown>[]>([]);
  // retry는 그릴 때마다 새 함수라 최신 것을 ref로 들고 있어 refreshAfterSeen이 늘 같은 함수가 되게 합니다(뷰어 onClose로 넘김).
  const retryRef = useRef(list.retry);
  retryRef.current = list.retry;

  /** 본 기록을 남깁니다. 실패해도 스토리는 이어 보고, 다음에 받을 때 그 기록이 다시 안 본 기록으로 보일 뿐입니다. */
  const markSeen = useCallback(
    (placeId: string, tasterId: string) => {
      pending.current.push(markStorySeen(accessToken, placeId, tasterId).catch(() => undefined));
    },
    [accessToken],
  );

  /** 본 기록이 있으면 남기기가 모두 끝난 뒤 첫 묶음부터 다시 받습니다(서버가 본 기록으로 순서를 다시 정함). */
  const refreshAfterSeen = useCallback(() => {
    const waiting = pending.current;
    if (!waiting.length) return;
    pending.current = [];
    void Promise.allSettled(waiting).then(() => retryRef.current());
  }, []);

  return { ...list, markSeen, refreshAfterSeen };
}
