import { useCallback, useMemo, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import { Avatar, BrandMark } from "../../components/BrandAssets";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import TasterAvatar from "../../components/TasterAvatar";
import { EmptyState, NotificationButton, Skeleton, TopBar } from "../../components/ui";
import type { FeedItem } from "../../services/places";
import { avatarSource } from "../../utils/profileMedia";
import FeedCard from "./FeedCard";
import {
  STORY_WINDOW_DAYS,
  addSeen,
  feedRecordsOf,
  readStorySeen,
  storyRecords,
  writeStorySeen,
  type StoryGroup,
  type StorySeen,
} from "./feedRecords";
import StoryViewer from "./StoryViewer";
import { useFeedPages, useStoryItems } from "./useFeedItems";

type FeedTab = "subscribed" | "all";

/** 구독이 없을 때 보여 줄 추천 맛객 수 */
const EMPTY_PICK_LIMIT = 3;

/**
 * 피드 탭(보드 07-01): 로고 · 알림, "맛객들의 새로운 기록" 제목, 구독 · 전체 칩, 구독한 맛객 스토리 링 줄, 최신 기록 목록.
 * 구독한 맛객이 없으면(보드 07-04) 제목·칩은 그대로 두고 목록 자리에 맛객 추천 안내를 둡니다.
 */
export default function FeedScreen() {
  const app = useAppData();
  const { tasterById, subscriptions, actions, preparePlaces } = app;
  const [tab, setTab] = useState<FeedTab>("subscribed");
  const [seen, setSeen] = useState<StorySeen>(readStorySeen);
  // 스토리를 여는 순간의 묶음을 고정해 둡니다(보는 중에 링 순서가 바뀌어도 위치가 흔들리지 않게).
  const [story, setStory] = useState<{ groups: StoryGroup[]; start: number } | null>(null);

  // 기록은 서버에서 최신순으로 FEED_PAGE_SIZE(10)씩 받습니다(사진이 큰 카드라 목록형 20보다 적게). 구독 탭은 구독 목록을 알아야
  // 받을 수 있어 커뮤니티 정보를 받은 뒤에 받고, 스토리는 구독한 맛객마다 최근 기록을 따로 받습니다(useFeedItems).
  const isSubscribedTab = tab === "subscribed";
  const subscribedIds = useMemo(
    () => subscriptions.map((subscription) => subscription.targetAccountId),
    [subscriptions],
  );
  const feed = useFeedPages(
    app.accessToken,
    isSubscribedTab ? subscribedIds : null,
    !isSubscribedTab || app.communityStatus === "loaded",
  );
  const storyItems = useStoryItems(app.accessToken, subscribedIds);

  /** 받은 항목의 장소에 작성자 프로필을 채워 카드로 만듭니다(피하고 싶은 조건이 있는 곳은 서버가 빼고 보냄). */
  const toRecords = (items: FeedItem[]) => {
    const prepared = preparePlaces(items.map((item) => item.place));
    return feedRecordsOf(items, new Map(prepared.map((place) => [place.id, place])), tasterById);
  };
  const records = toRecords(feed.items);
  const storySource = toRecords(storyItems);

  // 구독한 맛객마다 스토리 묶음을 만들고, 안 본 최근 기록이 있는 사람을 앞에 둡니다.
  // 신고로 가려진 맛객은 서버가 기록을 보내지 않고 프로필도 열리지 않으므로 링 줄에서 뺍니다(이름 · 사진도 드러나지 않게).
  const storyGroups = useMemo(() => {
    const groups: StoryGroup[] = subscriptions
      .filter((subscription) => !subscription.hiddenByReports)
      .map((subscription) => {
        const id = subscription.targetAccountId;
        const profile = tasterById.get(id);
        const tasterRecords = storySource.filter((record) => record.author.id === id);
        const story = storyRecords(tasterRecords, seen[id]);
        const first = tasterRecords[0];
        return {
          tasterId: id,
          name: first?.author.name || profile?.tasterName || subscription.targetNickname || "맛객",
          avatar: first?.author.avatar ?? avatarSource(profile?.avatar),
          variant: first?.author.variant ?? profile?.avatarVariant ?? 1,
          ...story,
        };
      });
    const latestOf = (group: StoryGroup) => Math.max(0, ...group.records.map((record) => record.time));
    return groups.sort(
      (left, right) =>
        Number(right.unseenCount > 0) - Number(left.unseenCount > 0) ||
        latestOf(right) - latestOf(left) ||
        right.records.length - left.records.length,
    );
  }, [subscriptions, storySource, tasterById, seen]);
  const playableGroups = useMemo(() => storyGroups.filter((group) => group.records.length > 0), [storyGroups]);

  const markSeen = useCallback((tasterId: string, recordKey: string) => {
    setSeen((current) => {
      const next = addSeen(current, tasterId, recordKey);
      if (next !== current) writeStorySeen(next);
      return next;
    });
  }, []);
  const closeStory = useCallback(() => setStory(null), []);

  function changeTab(next: FeedTab) {
    setTab(next);
  }

  // 구독 탭은 구독 목록도 받아야 "구독한 맛객이 없어요"(07-04)인지 알 수 있습니다(맛객 탭 tasterLoadState와 같은 기준).
  const communityFailed = isSubscribedTab && app.communityStatus === "failed";
  const isLoading = feed.status === "loading" && !communityFailed;
  const hasError = !isLoading && (feed.status === "failed" || communityFailed);
  const hasNoSubscriptions = isSubscribedTab && subscriptions.length === 0 && !isLoading && !hasError;

  return (
    <main className="r-screen r-feed">
      <TopBar title="맛다공 피드" isBrand right={<NotificationButton />} />
      {/* 구독한 맛객이 없어도 제목과 구독 · 전체 탭은 늘 두어 전체 기록으로 바로 넘어갈 수 있게 합니다(아래 07-04 안내만 바뀜). */}
      <h2 className="r-home-title r-feed__title">맛객들의 새로운 기록</h2>
      <div className="r-chips r-chips--list r-feed-tabs" role="tablist" aria-label="피드 범위">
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
            className={`r-chip ${tab === option.value ? "is-on" : ""}`}
            onClick={() => changeTab(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {storyGroups.length > 0 && (
        <nav className="r-feed-stories" aria-label="구독한 맛객 스토리">
          {storyGroups.map((group) => {
            const playableIndex = playableGroups.indexOf(group);
            const isFresh = group.unseenCount > 0;
            return (
              <button
                type="button"
                key={group.tasterId}
                className={`r-feed-story-chip${isFresh ? " is-fresh" : ""}`}
                aria-label={`${group.name}${isFresh ? `, 안 본 새 기록 ${group.unseenCount}개` : `, 최근 ${STORY_WINDOW_DAYS}일 새 기록 없음`}${playableIndex < 0 ? ", 기록 없음, 프로필 보기" : ", 스토리 보기"}`}
                onClick={() =>
                  playableIndex >= 0
                    ? setStory({ groups: playableGroups, start: playableIndex })
                    : go("profile", group.tasterId)
                }
              >
                <span className="r-feed-story-chip__ring">
                  <Avatar src={group.avatar} name={group.name} variant={group.variant} />
                </span>
              </button>
            );
          })}
        </nav>
      )}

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
            action={tab === "subscribed" ? { label: "전체 기록 보기", onClick: () => changeTab("all") } : undefined}
          />
        ) : (
          <>
            {records.map((record) => (
              <FeedCard key={record.key} record={record} />
            ))}
            <ListMore
              hasMore={feed.hasMore}
              onMore={feed.loadMore}
              itemCount={records.length}
              isLoading={feed.isLoadingMore}
            />
          </>
        )}
      </section>

      {story && <StoryViewer groups={story.groups} startGroup={story.start} onSeen={markSeen} onClose={closeStory} />}
    </main>
  );
}

/** 구독한 맛객이 없을 때(보드 07-04): 기호(BrandMark, 기록 완료와 같은 동그라미 · 반짝이)와 안내, 맛객 추천받기 · 맛객 둘러보기, "이런 맛객은 어때요?" 세 명. */
function EmptySubscriptions() {
  const { recommendedTasters, actions } = useAppData();
  const picks = recommendedTasters.slice(0, EMPTY_PICK_LIMIT);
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
