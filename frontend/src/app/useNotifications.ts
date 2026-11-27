import { useCallback, useEffect, useRef, useState } from "react";
import { useNotificationDialog } from "../components/NotificationDialog";
import {
  deleteAllNotifications,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markPassiveNotificationsRead,
} from "../services/community";
import type { NotificationFeed, UserNotification } from "../models/community";
import type { Screen } from "../models/place";
import { errorMessage } from "../utils/errorMessage";
import { RETRY_LATER_MESSAGE, type AppNotice } from "./AppData";

const REFRESH_INTERVAL_MS = 60_000;
const EMPTY_FEED: NotificationFeed = { items: [], unreadCount: 0 };

/**
 * 눌러서 이동할 곳이 없는 알림입니다. 알림함을 열면 바로 읽음으로 표시합니다.
 * 서버 NotificationService.markPassiveRead와 같은 기준(target_type이 비어 있음)입니다.
 */
function isPassiveUnread(item: UserNotification): boolean {
  return !item.readAt && item.targetType === null;
}

/**
 * 알림함 상태와 동작입니다. 1분마다·창으로 돌아올 때 새로 읽고, 알림함 화면을 열면 이동할 곳 없는 알림을 읽음 처리합니다.
 * 동시에 여러 곳에서 새로고침을 요청해도 요청은 하나만 보냅니다.
 */
export function useNotifications(accessToken: string, screen: Screen, notify: (notice: AppNotice) => void) {
  const { confirm } = useNotificationDialog();
  const [feed, setFeed] = useState<NotificationFeed>(EMPTY_FEED);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const pendingRequest = useRef<Promise<NotificationFeed | null> | null>(null);

  const refresh = useCallback(
    async (shouldShowLoading = false) => {
      if (pendingRequest.current) return pendingRequest.current;
      if (shouldShowLoading) setIsLoading(true);
      const request = (async () => {
        try {
          const nextFeed = await getNotifications(accessToken);
          setFeed(nextFeed);
          setError("");
          return nextFeed;
        } catch (cause) {
          setError(errorMessage(cause, "알림을 불러오지 못했어요."));
          return null;
        } finally {
          setIsLoading(false);
          pendingRequest.current = null;
        }
      })();
      pendingRequest.current = request;
      return request;
    },
    [accessToken],
  );

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    const refreshOnFocus = () => void refresh();
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (screen === "notifications") void refresh(feed.items.length === 0);
  }, [screen, feed.items.length, refresh]);

  useEffect(() => {
    if (screen !== "notifications") return;
    const passiveUnreadCount = feed.items.filter(isPassiveUnread).length;
    if (!passiveUnreadCount) return;
    const readAt = new Date().toISOString();
    setFeed((current) => ({
      ...current,
      unreadCount: Math.max(0, current.unreadCount - passiveUnreadCount),
      items: current.items.map((item) => (isPassiveUnread(item) ? { ...item, readAt } : item)),
    }));
    void markPassiveNotificationsRead(accessToken).catch(() => {
      void refresh();
    });
  }, [screen, feed.items, accessToken, refresh]);

  /** 방금 만든 알림을 서버 목록을 다시 읽기 전에 알림함 맨 앞에 넣습니다. */
  const add = useCallback((notification: UserNotification) => {
    setFeed((current) => {
      const isListed = current.items.some((item) => item.notificationId === notification.notificationId);
      return {
        items: [notification, ...current.items.filter((item) => item.notificationId !== notification.notificationId)],
        unreadCount: current.unreadCount + (!isListed && !notification.readAt ? 1 : 0),
      };
    });
    setError("");
  }, []);

  function runUpdate(request: Promise<unknown>, failureTitle: string) {
    void request
      .then(() => refresh())
      .catch((cause: unknown) =>
        notify({ kind: "error", title: failureTitle, message: errorMessage(cause, RETRY_LATER_MESSAGE) }),
      );
  }

  return {
    feed,
    isLoading,
    error,
    refresh,
    add,
    markRead: (item: UserNotification) => {
      if (!item.readAt)
        runUpdate(markNotificationRead(accessToken, item.notificationId), "알림을 읽음 처리하지 못했어요");
    },
    markAllRead: () => runUpdate(markAllNotificationsRead(accessToken), "알림을 읽음 처리하지 못했어요"),
    /** 알림 하나를 바로 목록에서 빼고(밀어서 지우기가 끊기지 않게) 서버에 지웁니다. 실패하면 서버 목록으로 되돌립니다. */
    remove: (id: string) => {
      setFeed((current) => {
        const removed = current.items.find((item) => item.notificationId === id);
        return {
          items: current.items.filter((item) => item.notificationId !== id),
          unreadCount: Math.max(0, current.unreadCount - (removed && !removed.readAt ? 1 : 0)),
        };
      });
      void deleteNotification(accessToken, id).catch((cause: unknown) => {
        void refresh();
        notify({ kind: "error", title: "알림을 지우지 못했어요", message: errorMessage(cause, RETRY_LATER_MESSAGE) });
      });
    },
    removeAll: async () => {
      const isAccepted = await confirm({
        title: "알림을 모두 지울까요?",
        message: "지운 알림은 다시 볼 수 없어요.",
        tone: "danger",
        confirmLabel: "모두 지우기",
      });
      if (!isAccepted) return;
      try {
        await deleteAllNotifications(accessToken);
        setFeed(EMPTY_FEED);
      } catch (cause) {
        notify({
          kind: "error",
          title: "알림을 모두 지우지 못했어요",
          message: errorMessage(cause, RETRY_LATER_MESSAGE),
        });
      }
    },
  };
}
