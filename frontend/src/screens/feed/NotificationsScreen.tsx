import { useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon, { type IconName } from "../../components/Icon";
import { EmptyState, SectionHead, Skeleton, TopBar } from "../../components/ui";
import { useSwipe } from "../../hooks/useSwipe";
import type { UserNotification } from "../../models/community";
import { DAY_MS, formatMonthDay, formatRelativeTime, parseTime, startOfDay } from "../../utils/format";

type NotificationGroup = { key: string; label: string; isOlder: boolean; items: UserNotification[] };

/** 꾹 누르기로 지우기를 여는 시간(ms)과, 그동안 손가락이 이만큼(px) 넘게 움직이면 스크롤·밀기로 봅니다. */
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 10;

/** 오늘을 빼고 이만큼 앞의 날까지는 날마다 따로 나누고, 그보다 오래된 알림은 "지난 알림" 하나로 묶습니다. */
const DAILY_PAST_DAYS = 6;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "11월 25일 (수)" */
function dayTitle(dayStart: number): string {
  const date = new Date(dayStart);
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`;
}

/**
 * 최근 1주일(오늘 포함 7일)은 날마다 "오늘 · 11월 27일 (금)", "어제 · …", "11월 25일 (수)" 띠로 나누고, 그 전 알림은
 * "지난 알림" 하나로 묶습니다. 서버가 준 순서(최신순)는 그대로 둡니다.
 */
function groupByDate(items: UserNotification[]): NotificationGroup[] {
  const today = startOfDay();
  const oldestDaily = today - DAILY_PAST_DAYS * DAY_MS;
  const daily = new Map<number, NotificationGroup>();
  const older: NotificationGroup = { key: "older", label: "지난 알림", isOlder: true, items: [] };
  for (const item of items) {
    const time = parseTime(item.createdAt);
    const dayStart = time === null ? null : startOfDay(new Date(time));
    if (dayStart === null || dayStart < oldestDaily) {
      older.items.push(item);
      continue;
    }
    let group = daily.get(dayStart);
    if (!group) {
      const prefix = dayStart >= today ? "오늘 · " : dayStart >= today - DAY_MS ? "어제 · " : "";
      group = { key: String(dayStart), label: `${prefix}${dayTitle(dayStart)}`, isOlder: false, items: [] };
      daily.set(dayStart, group);
    }
    group.items.push(item);
  }
  return [...[...daily.values()].sort((a, b) => Number(b.key) - Number(a.key)), older].filter(
    (group) => group.items.length > 0,
  );
}

/** 줄의 시각: 오늘은 "3시간 전", 그 주의 다른 날은 띠에 날짜가 있어 "오후 3:20", 지난 알림은 "11월 10일" */
function itemTime(item: UserNotification, group: NotificationGroup): string {
  if (group.isOlder) return formatMonthDay(item.createdAt);
  const time = parseTime(item.createdAt);
  if (time === null) return "";
  if (time >= startOfDay()) return formatRelativeTime(item.createdAt);
  return new Date(time).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
}

/** 알림 종류별 아이콘과 바탕색 */
function describeKind(item: UserNotification): { icon: IconName; tone: "brand" | "amber" } {
  if (item.notificationType === "NEW_SUBSCRIBER") return { icon: "user", tone: "brand" };
  if (item.notificationType === "SYSTEM_NOTICE") return { icon: "bell", tone: "amber" };
  if (item.notificationType === "PLACE_RECORD_CREATED") return { icon: "pin", tone: "brand" };
  return { icon: "fork", tone: "brand" };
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
 * 알림(#notifications, 보드 07-03). 상단 종 아이콘에서 엽니다. 날짜 회색 띠(최근 1주일은 날마다, 그 전은 "지난 알림") 아래
 * 알림 줄(연한 코랄 네모 속 아이콘 · 굵은 제목 두 줄까지 · 설명 · 시각 · 안 읽음 코랄 점 · >)입니다. 누르면 읽음으로 바꾸고
 * 그 화면으로 갑니다. 줄을 왼쪽으로 밀면 "지우기"가 나오고, 위쪽 바 오른쪽 "모두 지우기"로 한꺼번에 지웁니다(보드 밖 기능).
 */
export default function NotificationsScreen() {
  const app = useAppData();
  const { notificationFeed, isNotificationLoading, notificationError, actions } = app;
  const { items } = notificationFeed;
  const groups = useMemo(() => groupByDate(items), [items]);
  // 지우기 버튼이 드러난 줄은 하나뿐입니다(다른 줄을 밀거나 누르면 닫힘).
  const [swipedId, setSwipedId] = useState<string | null>(null);

  return (
    <main className="r-screen r-feed-noti">
      <TopBar
        title="알림"
        fallback="feed"
        right={
          items.length > 0 ? (
            <button type="button" className="r-text-button" onClick={() => void actions.deleteAllNotifications()}>
              모두 지우기
            </button>
          ) : undefined
        }
      />

      <div className="r-feed-noti__body">
        {isNotificationLoading ? (
          <Skeleton count={3} label="알림을 불러오는 중…" className="r-feed-noti__skeletons" />
        ) : notificationError ? (
          <EmptyState
            icon="bell"
            tone="error"
            title="알림을 불러오지 못했어요"
            message={notificationError}
            action={{ label: "다시 불러오기", onClick: () => void actions.refreshNotifications(true) }}
          />
        ) : items.length === 0 ? (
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
                <SectionHead title={group.label} className="r-section-head--date" />
                <ul className="r-feed-noti__list">
                  {group.items.map((item) => (
                    <NotificationRow
                      key={item.notificationId}
                      item={item}
                      time={itemTime(item, group)}
                      isSwiped={swipedId === item.notificationId}
                      onSwipe={(isOpen) => setSwipedId(isOpen ? item.notificationId : null)}
                      onOpen={() => {
                        actions.markNotificationRead(item);
                        resolveTarget(item)?.();
                      }}
                      onDelete={() => {
                        setSwipedId(null);
                        actions.deleteNotification(item.notificationId);
                      }}
                    />
                  ))}
                </ul>
              </section>
            ))}
            <p className="r-feed-noti__hint">알림을 왼쪽으로 밀거나 꾹 누르면 지울 수 있어요.</p>
          </>
        )}
      </div>
    </main>
  );
}

/**
 * 알림 한 줄. 왼쪽으로 밀거나 꾹 누르면(0.5초) 줄이 비켜나며 오른쪽 "지우기"가 드러나고, 오른쪽으로 밀거나 줄을 누르면
 * 닫힙니다. 키보드로 지우기 버튼에 오면(탭 이동) 같은 모양으로 드러납니다. 밀거나 꾹 누른 직후의 클릭은 알림 열기로 치지 않습니다.
 */
function NotificationRow({
  item,
  time,
  isSwiped,
  onSwipe,
  onOpen,
  onDelete,
}: {
  item: UserNotification;
  time: string;
  isSwiped: boolean;
  onSwipe: (isOpen: boolean) => void;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const swipedAt = useRef(0);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const swipe = useSwipe({
    threshold: 40,
    onLeft: () => {
      swipedAt.current = Date.now();
      onSwipe(true);
    },
    onRight: () => {
      swipedAt.current = Date.now();
      onSwipe(false);
    },
  });
  const kind = describeKind(item);

  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }
  // 꾹 누르기: 밀기 처리(useSwipe)와 같은 포인터 이벤트에 함께 겁니다.
  const pointerHandlers = {
    onPointerDown: (event: PointerEvent<HTMLLIElement>) => {
      swipe.onPointerDown(event);
      cancelPress();
      const timer = window.setTimeout(() => {
        press.current = null;
        swipedAt.current = Date.now();
        navigator.vibrate?.(10);
        onSwipe(true);
      }, LONG_PRESS_MS);
      press.current = { x: event.clientX, y: event.clientY, timer };
    },
    onPointerMove: (event: PointerEvent<HTMLLIElement>) => {
      const from = press.current;
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > LONG_PRESS_SLOP_PX) cancelPress();
    },
    onPointerUp: (event: PointerEvent<HTMLLIElement>) => {
      cancelPress();
      swipe.onPointerUp(event);
    },
    onPointerCancel: () => {
      cancelPress();
      swipe.onPointerCancel();
    },
    // 휴대폰에서 꾹 누를 때 뜨는 길게 누르기 메뉴를 막습니다.
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  };
  const hasTarget = resolveTarget(item) !== null;
  const isUnread = !item.readAt;

  return (
    <li
      className={`r-feed-noti__item${isUnread ? " is-unread" : " is-read"}${isSwiped ? " is-swiped" : ""}`}
      {...pointerHandlers}
    >
      <button
        type="button"
        className="r-feed-noti__open"
        aria-label={`${isUnread ? "읽지 않음, " : ""}${item.title}. ${item.message}${hasTarget ? ", 내용 보기" : ""}`}
        onClick={() => {
          if (Date.now() - swipedAt.current < 400) return;
          if (isSwiped) onSwipe(false);
          else onOpen();
        }}
      >
        <span className={`r-feed-noti__icon is-${kind.tone}`}>
          <Icon name={kind.icon} />
        </span>
        <span className="r-feed-noti__copy">
          <b>{item.title}</b>
          {item.message && <span>{item.message}</span>}
          <time dateTime={item.createdAt}>{time}</time>
        </span>
        {isUnread && <i className="r-feed-noti__dot" aria-hidden="true" />}
        <Icon name="chevron" />
      </button>
      <button
        type="button"
        className="r-feed-noti__delete"
        aria-label={`${item.title} 알림 지우기`}
        onFocus={() => onSwipe(true)}
        onClick={onDelete}
      >
        <Icon name="trash" />
        지우기
      </button>
    </li>
  );
}
