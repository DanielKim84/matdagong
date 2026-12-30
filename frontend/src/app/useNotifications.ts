import { useCallback, useEffect, useRef, useState } from "react";
import { useNotificationDialog } from "../components/NotificationDialog";
import {
  deleteAllNotifications,
  deleteNotification,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  markPassiveNotificationsRead,
} from "../services/community";
import { EMPTY_NOTIFICATION_FEED, type NotificationFeed, type UserNotification } from "../models/community";
import type { Screen } from "../models/place";
import { appendPage, mergeFirstPage } from "../utils/cursorPage";
import { localDayKey } from "../utils/dateGroups";
import { errorMessage } from "../utils/errorMessage";
import { RETRY_LATER_MESSAGE, type AppNotice } from "./AppData";

/** 화면을 보고 있는 동안 새 알림(종 모양의 점)을 이 간격으로 다시 읽습니다. */
const REFRESH_INTERVAL_MS = 60_000;
const notificationIdOf = (item: UserNotification) => item.notificationId;

/**
 * 눌러서 이동할 곳이 없는 알림입니다. 알림함을 열면 바로 읽음으로 표시합니다.
 * 서버 NotificationService.markPassiveRead와 같은 기준(target_type이 비어 있음)입니다.
 */
function isPassiveUnread(item: UserNotification): boolean {
  return !item.readAt && item.targetType === null;
}

/**
 * 알림함 상태와 동작입니다. 목록은 알림함 화면을 열 때와 그 화면에 있는 동안만 받고, 다른 화면에서는 1분마다·창으로
 * 돌아올 때 안 읽은 수만 받아 종 아이콘 점을 갱신합니다(서버 부담을 줄이려고). 알림함을 열면 이동할 곳 없는 알림을 읽음 처리합니다.
 * 서버가 20개씩 나눠 주므로(2026-12-18) 목록 끝에 닿으면 loadMore로 다음 묶음을 붙이고, 새로 읽을 때는 첫 묶음만 다시 받아
 * 이어 받아 둔 뒤쪽은 그대로 둡니다(utils/cursorPage mergeFirstPage). 읽음·지우기는 받아 둔 목록에도 바로 반영합니다(새로 읽기는
 * 첫 묶음만 맞추므로). 수(안 읽은 수·전체 수·날마다 수)는 서버가 묶음마다 전체 기준으로 줍니다.
 * 동시에 여러 곳에서 새로고침을 요청해도 요청은 하나만 보냅니다. 다만 읽음·지우기처럼 목록을 바꾼 뒤에는 그 전에 보낸 요청을
 * 다시 쓰지 않고, 바꾸기 전에 보낸 요청의 응답은 버립니다(지운 알림이 늦게 온 옛 응답으로 되살아나지 않게).
 */
export function useNotifications(accessToken: string, screen: Screen, notify: (notice: AppNotice) => void) {
  const { confirm } = useNotificationDialog();
  const [feed, setFeed] = useState<NotificationFeed>(EMPTY_NOTIFICATION_FEED);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const isLoadingMoreRef = useRef(false);
  const [isMoreFailed, setIsMoreFailed] = useState(false);
  const nextCursor = useRef<string | null>(null);
  nextCursor.current = feed.nextCursor;
  const [error, setError] = useState("");
  const pendingRequest = useRef<{ version: number; promise: Promise<NotificationFeed | null> } | null>(null);
  // 화면에서 목록을 바꿀 때마다(읽음 · 지우기) 올립니다. 응답은 보낼 때의 값과 같을 때만 씁니다.
  const changeVersion = useRef(0);
  const hasItems = useRef(false);
  hasItems.current = feed.items.length > 0;
  const currentScreen = useRef(screen);
  currentScreen.current = screen;

  const refresh = useCallback(
    async (shouldShowLoading = false) => {
      // 이미 보낸 요청을 다시 쓸 때도 불러오는 중 표시는 먼저 켭니다(빈 알림함이 "새로운 알림이 없어요"로 먼저 보이지 않게).
      if (shouldShowLoading) setIsLoading(true);
      const version = changeVersion.current;
      if (pendingRequest.current?.version === version) return pendingRequest.current.promise;
      const request = (async () => {
        try {
          const nextFeed = await getNotifications(accessToken);
          if (version !== changeVersion.current) return null;
          setFeed((current) => ({ ...nextFeed, ...mergeFirstPage(current, nextFeed, notificationIdOf) }));
          setError("");
          return nextFeed;
        } catch (cause) {
          if (version === changeVersion.current) setError(errorMessage(cause, "알림을 불러오지 못했어요."));
          return null;
        } finally {
          if (pendingRequest.current?.version === version) {
            pendingRequest.current = null;
            setIsLoading(false);
          }
        }
      })();
      pendingRequest.current = { version, promise: request };
      return request;
    },
    [accessToken],
  );

  /**
   * 알림함에 있으면 목록을, 다른 화면이면 안 읽은 수만 새로 읽습니다. 안 읽은 수도 목록처럼 그 사이 읽음·지우기를 했으면 버립니다.
   * 실패는 조용히 넘깁니다(종 아이콘 점만 늦게 바뀌고, 알림함을 열면 목록을 다시 받음).
   */
  const poll = useCallback(() => {
    if (currentScreen.current === "notifications") {
      void refresh();
      return;
    }
    const version = changeVersion.current;
    void getUnreadNotificationCount(accessToken)
      .then(({ unreadCount }) => {
        if (version !== changeVersion.current) return;
        setFeed((current) => (current.unreadCount === unreadCount ? current : { ...current, unreadCount }));
      })
      .catch(() => undefined);
  }, [accessToken, refresh]);

  useEffect(() => {
    poll();
    const timer = window.setInterval(poll, REFRESH_INTERVAL_MS);
    window.addEventListener("focus", poll);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
    };
  }, [poll]);

  // 알림함을 열 때 목록을 새로 읽습니다(다른 화면에서는 안 읽은 수만 받으므로 열 때마다). 지우기로 목록 수가 바뀔 때는 다시 읽지 않습니다.
  useEffect(() => {
    if (screen === "notifications") void refresh(!hasItems.current);
  }, [screen, refresh]);

  useEffect(() => {
    if (screen !== "notifications") return;
    const passiveUnreadCount = feed.items.filter(isPassiveUnread).length;
    if (!passiveUnreadCount) return;
    const readAt = new Date().toISOString();
    changeVersion.current += 1;
    setFeed((current) => ({
      ...current,
      unreadCount: Math.max(0, current.unreadCount - passiveUnreadCount),
      items: current.items.map((item) => (isPassiveUnread(item) ? { ...item, readAt } : item)),
    }));
    // 읽음 표시로 그 전에 보낸 목록 요청의 응답은 버려지므로, 성공·실패와 상관없이 서버 목록을 다시 읽습니다.
    void markPassiveNotificationsRead(accessToken)
      .catch(() => undefined)
      .then(() => refresh());
  }, [screen, feed.items, accessToken, refresh]);

  /**
   * 다음 묶음을 받아 목록 끝에 붙입니다(알림함 끝의 ListMore). 받는 중이거나 더 없으면 무시합니다. 그 사이 읽음·지우기를 했으면
   * 응답을 버리고(목록 끝이 아직 보이면 ListMore가 다시 부름), 못 받으면 isMoreFailed로 알려 목록 끝이 "더 불러오지 못했어요 · 다시 불러오기"를 그립니다.
   */
  const loadMore = useCallback(async () => {
    const cursor = nextCursor.current;
    if (!cursor || isLoadingMoreRef.current) return;
    const version = changeVersion.current;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    setIsMoreFailed(false);
    try {
      const next = await getNotifications(accessToken, cursor);
      if (version !== changeVersion.current) return;
      setFeed((current) =>
        current.nextCursor === cursor ? { ...next, ...appendPage(current, next, notificationIdOf) } : current,
      );
    } catch {
      // 다음 묶음만 못 받은 것이라 받아 둔 목록은 그대로 두고 목록 끝에서 알립니다.
      setIsMoreFailed(true);
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [accessToken]);

  /** 받아 둔 알림 중 한 줄(없으면 모두)을 지금 읽음으로 바꿉니다. 서버 읽음 처리 뒤 새로 읽기는 첫 묶음만 맞추므로 뒤쪽도 여기서 바꿉니다. */
  function markReadLocally(id?: string) {
    const readAt = new Date().toISOString();
    setFeed((current) => {
      const marked = current.items.filter((item) => !item.readAt && (!id || item.notificationId === id)).length;
      return {
        ...current,
        unreadCount: id ? Math.max(0, current.unreadCount - marked) : 0,
        items: current.items.map((item) =>
          !item.readAt && (!id || item.notificationId === id) ? { ...item, readAt } : item,
        ),
      };
    });
  }

  function runUpdate(request: Promise<unknown>, failureTitle: string) {
    changeVersion.current += 1;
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
    /** 기다리지 않고 지금 새로 읽습니다(알림함이면 목록, 아니면 안 읽은 수). 기록 저장 뒤 서버가 만든 알림을 바로 보이게 합니다. */
    checkNew: poll,
    isLoadingMore,
    isMoreFailed,
    loadMore,
    markRead: (item: UserNotification) => {
      if (item.readAt) return;
      markReadLocally(item.notificationId);
      runUpdate(markNotificationRead(accessToken, item.notificationId), "알림을 읽음 처리하지 못했어요");
    },
    markAllRead: () => {
      markReadLocally();
      runUpdate(markAllNotificationsRead(accessToken), "알림을 읽음 처리하지 못했어요");
    },
    /**
     * 알림 하나를 바로 목록에서 빼고(밀어서 지우기가 끊기지 않게) 서버에 지웁니다. 전체 수·그날 수도 하나 줄입니다. 실패하면 서버
     * 목록으로 되돌립니다.
     */
    remove: (id: string) => {
      changeVersion.current += 1;
      setFeed((current) => {
        const removed = current.items.find((item) => item.notificationId === id);
        if (!removed) return current;
        const day = localDayKey(removed.createdAt);
        return {
          ...current,
          items: current.items.filter((item) => item.notificationId !== id),
          unreadCount: Math.max(0, current.unreadCount - (removed.readAt ? 0 : 1)),
          totalCount: Math.max(0, current.totalCount - 1),
          dayCounts: current.dayCounts.map((entry) =>
            entry.day === day ? { ...entry, count: Math.max(0, entry.count - 1) } : entry,
          ),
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
        changeVersion.current += 1;
        setFeed(EMPTY_NOTIFICATION_FEED);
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
