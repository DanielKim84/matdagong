import { useMemo, useState } from "react";
import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import type { GroupTone } from "../../components/GroupIcon";
import Icon, { type IconName } from "../../components/Icon";
import ListMore from "../../components/ListMore";
import SwipeRow from "../../components/SwipeRow";
import { EmptyState, Skeleton, TopBar } from "../../components/ui";
import type { UserNotification } from "../../models/community";
import { countByDayGroups, groupByDay, type DateGroup } from "../../utils/dateGroups";
import { formatDotDate, formatRelativeTime, parseTime, startOfDay } from "../../utils/format";

type NotificationGroup = DateGroup<UserNotification>;

/** 오늘을 빼고 이만큼 앞의 날까지(최근 1주일)는 날마다 나누고, 그보다 오래된 알림은 "지난 알림" 하나로 묶습니다. */
const DAY_GROUPING = { dailyPastDays: 6, olderLabel: "지난 알림" };

/** 줄의 시각: 오늘은 "3시간 전", 그 주의 다른 날은 띠에 날짜가 있어 "오후 3:20", 지난 알림은 "2026.11.10"(formatDotDate) */
function itemTime(item: UserNotification, group: NotificationGroup): string {
  if (group.isOlder) return formatDotDate(item.createdAt);
  const time = parseTime(item.createdAt);
  if (time === null) return "";
  if (time >= startOfDay()) return formatRelativeTime(item.createdAt);
  return new Date(time).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
}

/**
 * 알림 종류별 아이콘과 연한 색 원 색(GroupIcon 색): 알림 수신 설정(AccountSettingsScreen)의 같은 종류와 같은 색입니다.
 * 새 구독자 초록 · 맛다공 소식 노랑 · 새 기록 파랑.
 */
function describeKind(item: UserNotification): { icon: IconName; tone: GroupTone } {
  if (item.notificationType === "NEW_SUBSCRIBER") return { icon: "user", tone: "green" };
  if (item.notificationType === "SYSTEM_NOTICE") return { icon: "bell", tone: "amber" };
  if (item.notificationType === "PLACE_RECORD_CREATED") return { icon: "pin", tone: "blue" };
  return { icon: "fork", tone: "blue" };
}

/** 알림을 누르면 갈 곳: 장소 알림은 맛집 상세, 구독자 알림은 구독 관리의 나를 구독 탭. 갈 곳이 없으면 null입니다. */
function resolveTarget(item: UserNotification): (() => void) | null {
  if (item.targetType === "PLACE" && item.targetId) {
    const id = item.targetId;
    return () => go("place", id);
  }
  if (item.targetType === "MY_SUBSCRIBERS") return () => go("subscriptions", "incoming");
  return null;
}

/**
 * 알림(#notifications, 보드 07-03). 상단 종 아이콘에서 엽니다. 연한 코랄 날짜 띠(.r-date-band, 최근 1주일은 날마다, 그 전은
 * "지난 알림") 아래 알림 줄(알림 종류별 색 네모 속 아이콘 · 굵은 제목 · 설명 · 시각 · 안 읽음 코랄 점 · >)입니다. 누르면
 * 읽음으로 바꾸고 그 화면으로 갑니다. 줄을 왼쪽으로 밀거나 꾹 누르면 "지우기"(SwipeRow), 위쪽 바 오른쪽 "모두 지우기"로
 * 한꺼번에 지웁니다(보드 밖 기능). 안 읽은 알림이 있으면 그 옆 "모두 읽음"으로 한꺼번에 읽음 처리합니다(보드 밖 기능, 2026-12-11 사용자 결정). 지우기는 두 번 눌러야 해서 따로 확인·완료 안내를 띄우지 않습니다.
 * 서버가 20개씩 나눠 주므로 목록 끝(ListMore)에 닿으면 다음 묶음을 받아 붙입니다(app/useNotifications loadMore, 2026-12-18).
 */
export default function NotificationsScreen() {
  const app = useAppData();
  const {
    notificationFeed,
    isNotificationLoading,
    isNotificationLoadingMore,
    isNotificationMoreFailed,
    notificationError,
    actions,
  } = app;
  const { items, unreadCount, totalCount, nextCursor } = notificationFeed;
  const groups = useMemo(() => groupByDay(items, (item) => item.createdAt, DAY_GROUPING), [items]);
  // 날짜 띠의 "N개"는 받아 둔 묶음과 상관없이 그날 알림 전체 수입니다(서버가 센 날마다 수, 더 받아도 수가 바뀌지 않게).
  const dayCounts = useMemo(
    () => countByDayGroups(notificationFeed.dayCounts, DAY_GROUPING),
    [notificationFeed.dayCounts],
  );
  // 받은 줄을 모두 지웠어도 서버에 더 있으면(nextCursor) 빈 안내 대신 목록 끝 "더 보기"가 다음 묶음을 받습니다.
  const isEmpty = items.length === 0 && !nextCursor;
  // 지우기 버튼이 드러난 줄은 하나뿐입니다(다른 줄을 밀거나 누르면 닫힘).
  const [swipedId, setSwipedId] = useState<string | null>(null);

  return (
    <main className="r-screen r-feed-noti">
      <TopBar
        title="알림"
        fallback="feed"
        right={
          totalCount > 0 || items.length > 0 ? (
            <span className="r-feed-noti__actions">
              {unreadCount > 0 && (
                <button type="button" className="r-text-button" onClick={actions.markAllNotificationsRead}>
                  모두 읽음
                </button>
              )}
              <button type="button" className="r-text-button" onClick={() => void actions.deleteAllNotifications()}>
                모두 지우기
              </button>
            </span>
          ) : undefined
        }
      />

      <div className="r-feed-noti__body">
        {isNotificationLoading ? (
          <Skeleton count={3} label="알림을 불러오고 있어요…" className="r-feed-noti__skeletons" />
        ) : notificationError && isEmpty ? (
          // 목록이 있으면 1분마다·창으로 돌아올 때 새로 읽기가 한 번 실패해도 보던 목록을 그대로 둡니다.
          <EmptyState
            icon="bell"
            tone="error"
            title="알림을 불러오지 못했어요"
            message={notificationError}
            action={{ label: "다시 불러오기", onClick: () => void actions.refreshNotifications(true) }}
          />
        ) : isEmpty ? (
          <EmptyState
            icon="bell"
            title="새로운 알림이 없어요"
            message={
              <>
                구독한 맛객의 새 기록과 구독 소식을
                <br />
                이곳에서 알려 드릴게요.
              </>
            }
          />
        ) : (
          <>
            {groups.map((group) => (
              <section className="r-feed-noti__group" key={group.key} aria-label={group.label}>
                <p className="r-date-band">
                  {group.label} <small>{dayCounts[group.key] ?? group.items.length}개</small>
                </p>
                <ul className="r-feed-noti__list">
                  {group.items.map((item) => {
                    const kind = describeKind(item);
                    const hasTarget = resolveTarget(item) !== null;
                    const isUnread = !item.readAt;
                    return (
                      <SwipeRow
                        key={item.notificationId}
                        className={`r-feed-noti__item${isUnread ? " is-unread" : " is-read"}`}
                        isOpen={swipedId === item.notificationId}
                        onOpenChange={(isOpen) => setSwipedId(isOpen ? item.notificationId : null)}
                        action={{
                          label: "지우기",
                          icon: "trash",
                          ariaLabel: `${item.title} 알림 지우기`,
                          onClick: () => {
                            setSwipedId(null);
                            actions.deleteNotification(item.notificationId);
                          },
                        }}
                      >
                        <button
                          type="button"
                          className="r-feed-noti__open"
                          aria-label={`${isUnread ? "읽지 않음, " : ""}${item.title}. ${item.message}${hasTarget ? ", 내용 보기" : ""}`}
                          onClick={() => {
                            actions.markNotificationRead(item);
                            resolveTarget(item)?.();
                          }}
                        >
                          <span className={`r-feed-noti__icon r-group-icon r-group-icon--${kind.tone}`}>
                            <Icon name={kind.icon} />
                          </span>
                          <span className="r-feed-noti__copy">
                            <b>{item.title}</b>
                            {item.message && <span>{item.message}</span>}
                            <time dateTime={item.createdAt}>{itemTime(item, group)}</time>
                          </span>
                          {isUnread && <i className="r-feed-noti__dot" aria-hidden="true" />}
                          <Icon name="chevron" />
                        </button>
                      </SwipeRow>
                    );
                  })}
                </ul>
              </section>
            ))}
            <ListMore
              hasMore={!!nextCursor}
              onMore={() => void actions.loadMoreNotifications()}
              itemCount={items.length}
              isLoading={isNotificationLoadingMore}
              isFailed={isNotificationMoreFailed}
            />
            <p className="r-swipe-hint">알림을 왼쪽으로 밀거나 꾹 누르면 지울 수 있어요.</p>
          </>
        )}
      </div>
    </main>
  );
}
