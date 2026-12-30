import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import { Avatar, BrandMark } from "../../components/BrandAssets";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import RetryNote from "../../components/RetryNote";
import TasterAvatar from "../../components/TasterAvatar";
import { EmptyState, NotificationButton, Skeleton, TopBar } from "../../components/ui";
import { useKeptState } from "../../hooks/useKeptState";
import { useEndReached } from "../../hooks/useEndReached";
import type { TasterBrowseQuery } from "../../services/community";
import { avatarSource } from "../../utils/profileMedia";
import { useTasterBrowse } from "../tasters/useTasterBrowse";
import FeedCard from "./FeedCard";
import { STORY_WINDOW_DAYS, feedRecordsOf, type FeedRecord, type StoryGroup } from "./feedRecords";
import StoryViewer from "./StoryViewer";
import { useFeedPages, useStoryGroups } from "./useFeedItems";

type FeedTab = "subscribed" | "all";

/** 구독이 없을 때 보여 줄 추천 맛객 수 */
const EMPTY_PICK_LIMIT = 3;
/**
 * 구독이 없을 때의 추천: 공개 기록이 있고 아직 구독하지 않은 맛객 중 취향이 겹치거나 믿고 가는 맛객을 추천순으로(서버가 거르고 줄 세움,
 * 커뮤니티 TasterService.browse). 그런 맛객이 없으면 "이런 맛객은 어때요?" 칸을 숨깁니다.
 */
const EMPTY_PICK_QUERY: Omit<TasterBrowseQuery, "cursor"> = {
  sort: "TASTE",
  focus: "ALL",
  scope: "ALL",
  subscription: "UNSUBSCRIBED",
  tasteOrTrustOnly: true,
};

/**
 * 피드 탭(보드 07-01): 로고 · 알림, "맛객들의 새로운 기록" 제목, 구독 · 전체 칩, 구독한 맛객 스토리 링 줄(얼굴 아래 이름, 안 본 새 기록 수), 최신 기록 목록.
 * 구독한 맛객이 없으면(보드 07-04) 제목·칩은 그대로 두고 목록 자리에 맛객 추천 안내를 둡니다.
 */
export default function FeedScreen() {
  const app = useAppData();
  const { tasterById, subscriptionIds, actions } = app;
  // 보던 탭(구독 · 전체)은 상세를 다녀오거나 다른 탭에 갔다 와도 그대로 둡니다(앱을 켜 둔 동안, hooks/useKeptState, 2026-12-29 사용자 결정).
  const [tab, setTab] = useKeptState<FeedTab>("feed.tab", "subscribed");
  // 스토리 뷰어를 연 맛객 위치(넘겨 볼 기록이 있는 맛객 중). 스토리 줄은 서버 순서 그대로이고 보는 동안에는 뒤에 붙기만 하므로(본 기록에
  // 따른 순서는 닫은 뒤 다시 받아 맞춤) 위치가 흔들리지 않습니다.
  const [storyStart, setStoryStart] = useState<number | null>(null);
  const lastStoryChip = useRef<HTMLButtonElement>(null);

  // 기록은 서버가 최신순으로 10개씩(사진이 큰 카드라 목록형 20보다 적게) 나눠 주고, 구독 탭의 구독 맛객도 서버가 구합니다(useFeedItems).
  // 구독 탭은 구독 ID 묶음을 받은 뒤에 받아야 "구독한 맛객이 없어요"(07-04)와 빈 목록이 깜빡이지 않습니다.
  const isSubscribedTab = tab === "subscribed";
  // 구독 ID 묶음이 바뀐 것을 알리는 값입니다(서버로 보내지 않음). 구독·해지하면 구독 탭과 스토리 줄을 첫 묶음부터 다시 받습니다.
  const subscriptionKey = useMemo(() => subscriptionIds.join(","), [subscriptionIds]);
  const feed = useFeedPages(
    app.accessToken,
    isSubscribedTab ? "SUBSCRIBED" : "ALL",
    subscriptionKey,
    !isSubscribedTab || app.communityStatus === "loaded",
  );
  // 스토리 줄은 서버가 구독한 맛객을 안 본 새 기록이 있는 맛객 먼저 20명씩 줄 세워 줍니다(가려진 맛객은 서버가 뺌).
  const stories = useStoryGroups(app.accessToken, subscriptionKey);
  const { markSeen: rememberSeen, refreshAfterSeen, loadMore: loadMoreStories } = stories;
  // 피드 기록 작성자와 받은 스토리 줄 맛객의 프로필(이름·사진·신뢰·취향 %)은 그 맛객만 물어 받아 둡니다(app/useTasterProfiles).
  const { requestTasters } = actions;
  const authorKey = [
    ...new Set([
      ...feed.items.flatMap((item) => (item.lead ? [item.lead.tasterId] : [])).filter((id) => !app.isMyTasterId(id)),
      ...stories.items.map((group) => group.tasterId),
    ]),
  ]
    .sort()
    .join(",");
  useEffect(() => {
    if (authorKey) requestTasters(authorKey.split(","));
  }, [authorKey, requestTasters]);

  // 받은 카드에 작성자 프로필을 채웁니다(피하고 싶은 조건이 있는 곳은 서버가 빼고 보냄). 받은 목록·프로필이 바뀔 때만 다시 만듭니다.
  const records = useMemo(() => feedRecordsOf(feed.items, tasterById), [feed.items, tasterById]);

  // 받은 스토리 줄 맛객마다 넘겨 볼 기록(서버가 고름)에 이름·사진을 채웁니다. 순서는 서버가 정한 그대로 둡니다.
  const storyGroups = useMemo(
    () =>
      stories.items.map((item): StoryGroup => {
        const profile = tasterById.get(item.tasterId);
        const groupRecords = feedRecordsOf(item.records, tasterById);
        const first = groupRecords[0];
        return {
          tasterId: item.tasterId,
          name: first?.author.name || profile?.tasterName || "맛객",
          avatar: first?.author.avatar ?? avatarSource(profile?.avatar),
          variant: first?.author.variant ?? profile?.avatarVariant ?? 1,
          records: groupRecords,
          unseenCount: item.unseenCount,
        };
      }),
    [stories.items, tasterById],
  );
  const playableGroups = useMemo(() => storyGroups.filter((group) => group.records.length > 0), [storyGroups]);
  // 기록이 없는 맛객은 서버 순서 맨 뒤라, 받은 마지막 맛객에게 기록이 있을 때만 뷰어가 넘겨 볼 맛객이 더 있을 수 있습니다.
  const hasMorePlayable = stories.hasMore && (storyGroups.at(-1)?.records.length ?? 0) > 0;
  // 가로 줄을 끝(받은 마지막 링)까지 넘기면 다음 20명을 붙입니다.
  useEndReached(lastStoryChip, stories.hasMore, loadMoreStories, storyGroups.length);

  const markSeen = useCallback((record: FeedRecord) => rememberSeen(record.place.id, record.author.id), [rememberSeen]);
  const closeStory = useCallback(() => {
    setStoryStart(null);
    refreshAfterSeen();
  }, [refreshAfterSeen]);

  // 구독 탭은 구독 ID 묶음도 받아야 "구독한 맛객이 없어요"(07-04)인지 알 수 있습니다.
  const communityFailed = isSubscribedTab && app.communityStatus === "failed";
  const isLoading = feed.status === "loading" && !communityFailed;
  const hasError = !isLoading && (feed.status === "failed" || communityFailed);
  const hasNoSubscriptions = isSubscribedTab && subscriptionIds.length === 0 && !isLoading && !hasError;

  return (
    <main className="r-screen r-feed">
      <TopBar title="맛다공 피드" isBrand right={<NotificationButton />} />
      {/* 맨 위는 구독한 맛객 스토리 줄입니다(구독 · 전체 탭과 상관없이 늘 구독한 맛객). 그 아래 가는 선으로 나누고, 제목과 구독 · 전체 탭을
          한 줄에 둡니다: 탭이 바꾸는 것은 아래 기록 목록뿐이라 목록 제목 옆에 붙였습니다(2026-12-23 사용자 결정 D안. 보드 07-01은 제목 →
          탭 → 스토리 줄이라 탭이 스토리 줄도 바꾸는 것처럼 보였음). 구독한 맛객이 없으면 스토리 줄 없이 제목 · 탭만 둡니다(07-04). */}
      {/* 스토리 줄을 못 받았으면 줄이 말없이 사라지지 않게 그 자리에 한 줄 안내와 "다시 불러오기"를 둡니다. */}
      {!storyGroups.length && stories.status === "failed" && (
        <RetryNote className="r-feed-story-failed" message="스토리를 불러오지 못했어요." onRetry={stories.retry} />
      )}
      {storyGroups.length > 0 && (
        <section className="r-feed-story-section" aria-label="구독한 맛객 스토리">
          <nav className="r-feed-stories">
            {storyGroups.map((group, index) => {
              const playableIndex = playableGroups.indexOf(group);
              const isFresh = group.unseenCount > 0;
              return (
                <button
                  type="button"
                  key={group.tasterId}
                  ref={index === storyGroups.length - 1 ? lastStoryChip : undefined}
                  className={`r-feed-story-chip${isFresh ? " is-fresh" : ""}`}
                  aria-label={`${group.name}${isFresh ? `, 안 본 새 기록 ${group.unseenCount}개` : `, 최근 ${STORY_WINDOW_DAYS}일 새 기록 없음`}${playableIndex < 0 ? ", 기록 없음, 프로필 보기" : ", 스토리 보기"}`}
                  onClick={() => (playableIndex >= 0 ? setStoryStart(playableIndex) : go("profile", group.tasterId))}
                >
                  <span className="r-feed-story-chip__ring">
                    <Avatar src={group.avatar} name={group.name} variant={group.variant} />
                    {/* 안 본 새 기록 수(링 오른쪽 위) */}
                    {isFresh && (
                      <em className="r-feed-story-chip__count" aria-hidden="true">
                        {group.unseenCount}
                      </em>
                    )}
                  </span>
                  {/* 얼굴 아래 이름(길면 …). 보드 07-01은 얼굴만이지만 누구인지 알 수 있게 되살렸습니다(2026-12-28). */}
                  <small>{group.name}</small>
                </button>
              );
            })}
          </nav>
        </section>
      )}

      <div className="r-feed-head">
        <h2 className="r-home-title r-feed__title">맛객들의 새로운 기록</h2>
        <div className="r-feed-tabs" role="tablist" aria-label="피드 범위">
          {(
            [
              { value: "subscribed", label: "구독" },
              { value: "all", label: "전체" },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={tab === option.value}
              className={tab === option.value ? "is-on" : ""}
              onClick={() => setTab(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <section className="r-feed-list" aria-label={tab === "subscribed" ? "구독한 맛객의 기록" : "맛객들의 최신 기록"}>
        {isLoading ? (
          <Skeleton shape="card" count={2} label="기록을 불러오고 있어요…" className="r-feed-skeletons" />
        ) : hasError ? (
          <EmptyState
            tone="error"
            title="기록을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{
              label: "다시 불러오기",
              onClick: communityFailed ? () => void actions.refreshCommunity().catch(() => undefined) : feed.retry,
            }}
          />
        ) : hasNoSubscriptions ? (
          <EmptySubscriptions />
        ) : records.length === 0 ? (
          <EmptyState
            icon="book"
            title={tab === "subscribed" ? "구독한 맛객의 새 기록이 아직 없어요" : "아직 공개된 기록이 없어요"}
            message={
              tab === "subscribed"
                ? "새 기록이 올라오면 이곳과 알림으로 알려 드릴게요."
                : "맛객들이 기록을 남기면 이곳에 모여요."
            }
            action={tab === "subscribed" ? { label: "전체 기록 보기", onClick: () => setTab("all") } : undefined}
          />
        ) : (
          <>
            {records.map((record) => (
              <FeedCard key={record.key} record={record} showsSubscribed={!isSubscribedTab} />
            ))}
            <ListMore
              hasMore={feed.hasMore}
              onMore={feed.loadMore}
              itemCount={records.length}
              isLoading={feed.isLoadingMore}
              isFailed={feed.isMoreFailed}
            />
          </>
        )}
      </section>

      {storyStart !== null && (
        <StoryViewer
          groups={playableGroups}
          startGroup={storyStart}
          hasMore={hasMorePlayable}
          isLoadingMore={stories.isLoadingMore}
          onLoadMore={loadMoreStories}
          onSeen={markSeen}
          onClose={closeStory}
        />
      )}
    </main>
  );
}

/** 구독한 맛객이 없을 때(보드 07-04): 기호(BrandMark, 기록 완료와 같은 구름 · 반짝이)와 안내, 맛객 추천받기 · 맛객 둘러보기, "이런 맛객은 어때요?" 세 명. */
function EmptySubscriptions() {
  const { accessToken, actions } = useAppData();
  const picks = useTasterBrowse(accessToken, EMPTY_PICK_QUERY, actions.rememberTasters).items.slice(
    0,
    EMPTY_PICK_LIMIT,
  );
  return (
    <div className="r-feed-empty">
      <BrandMark />
      <h3>아직 구독한 맛객이 없어요</h3>
      <p>
        좋아하는 맛객을 구독하고
        <br />
        그들의 새로운 기록과 스토리를 만나보세요.
      </p>
      <div className="r-feed-empty__actions">
        <button
          type="button"
          className="r-button r-button--primary r-button--block"
          onClick={() => go("taster-recommendations")}
        >
          <Icon name="people" />
          맛객 추천받기
        </button>
        <button type="button" className="r-button r-button--secondary r-button--block" onClick={() => go("tasters")}>
          <Icon name="search" />
          맛객 둘러보기
        </button>
      </div>
      {picks.length > 0 && (
        <section className="r-feed-empty__picks" aria-labelledby="feed-picks-title">
          <h3 id="feed-picks-title">이런 맛객은 어때요?</h3>
          <ul>
            {picks.map((taster) => (
              <li key={taster.tasterId}>
                <button type="button" onClick={() => go("profile", taster.tasterId)}>
                  <TasterAvatar taster={taster} />
                  <b>{taster.tasterName}</b>
                </button>
                <button
                  type="button"
                  className="r-feed-empty__subscribe"
                  onClick={() => actions.openSubscription(taster.tasterId)}
                >
                  구독하기
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
