/** 앱 공통 확인창·안내창입니다. 열린 동안 배경 스크롤은 hooks/usePageScrollLock으로 잠급니다. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePageScrollLock } from "../hooks/usePageScrollLock";
import Icon, { type IconName } from "./Icon";

/**
 * 창의 뜻(색과 기본 아이콘): danger 지우기처럼 되돌릴 수 없는 확인(휴지통), error 실패 안내(느낌표), warning 주의가 필요한 확인(느낌표, 노랑),
 * info 안내(i), success 끝남(체크). 뜻에 더 맞는 아이콘이 있으면 icon으로 바꿉니다(로그아웃·공개 범위·구독 등).
 */
type NoticeTone = "danger" | "error" | "info" | "success" | "warning";
const TONE_ICONS: Record<NoticeTone, IconName> = {
  danger: "trash",
  error: "alert",
  info: "info",
  success: "check",
  warning: "alert",
};
type DialogOptions = {
  title: string;
  message: string;
  /** 한 줄 값(예: 유료 구독 해지 예약의 이용 종료일)을 보여 주는 상자입니다. */
  detail?: { label: string; value: string };
  tone?: NoticeTone;
  /** 톤의 기본 아이콘(TONE_ICONS) 대신 쓸 아이콘입니다. */
  icon?: IconName;
  confirmLabel?: string;
  /** 확인창의 왼쪽 버튼 글(기본 "취소"). 두 선택지 중 하나를 고르는 확인창(예: "이어 가지 않기")에서 바꿉니다. */
  cancelLabel?: string;
};
type DialogMode = "confirm" | "alert";
type DialogRequest = DialogOptions & { mode: DialogMode };
type QueuedAlert = { options: DialogOptions; resolve: () => void };
/** 확인 버튼 true, 왼쪽 버튼(cancelLabel) false, 바깥을 누르거나 Esc로 닫으면 null입니다. */
type DialogResult = boolean | null;
type NotificationContextValue = {
  confirm: (options: DialogOptions) => Promise<boolean>;
  /**
   * 두 선택지 중 하나를 고르는 확인창입니다. confirm과 달리 닫기(null)와 왼쪽 버튼(false)을 나눠 돌려줘, 닫으면 아무것도
   * 하지 않게 할 수 있습니다(예: 유료 구독 해지 예약의 "끝나면 무료 구독으로 이어 갈까요?", 2026-12-11 사용자 결정).
   */
  choose: (options: DialogOptions) => Promise<DialogResult>;
  alert: (options: DialogOptions) => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);
/** 확인과 안내를 한 가지 다이얼로그 디자인으로 제공해 브라우저 기본 팝업을 피합니다. */
export function NotificationDialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const resolveRequest = useRef<((result: DialogResult) => void) | null>(null);
  const activeMode = useRef<DialogMode | null>(null);
  const queuedAlerts = useRef<QueuedAlert[]>([]);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const acceptButton = useRef<HTMLButtonElement>(null);
  usePageScrollLock(!!request);

  const open = useCallback((options: DialogOptions, mode: DialogMode, resolve: (result: DialogResult) => void) => {
    resolveRequest.current = resolve;
    activeMode.current = mode;
    setRequest({ ...options, mode });
  }, []);

  const finish = useCallback(
    (result: DialogResult) => {
      const resolve = resolveRequest.current;
      resolveRequest.current = null;
      activeMode.current = null;
      const next = queuedAlerts.current.shift();
      if (next) open(next.options, "alert", () => next.resolve());
      else setRequest(null);
      resolve?.(result);
    },
    [open],
  );

  const choose = useCallback(
    (options: DialogOptions) =>
      new Promise<DialogResult>((resolve) => {
        // 한 번에 하나의 확인창만 열어 사용자 응답이 다른 작업에 섞이지 않게 합니다(이미 열려 있으면 닫은 것으로 봄).
        if (resolveRequest.current) {
          resolve(null);
          return;
        }
        open(options, "confirm", resolve);
      }),
    [open],
  );

  /** 확인 버튼만 true이고, 왼쪽 버튼과 닫기는 모두 false입니다. */
  const confirm = useCallback(async (options: DialogOptions) => (await choose(options)) === true, [choose]);

  const alert = useCallback(
    (options: DialogOptions) =>
      new Promise<void>((resolve) => {
        // 확인창이 열려 있으면 답을 받은 뒤 보여 주고, 안내창끼리는 새 안내가 이전 안내를 대신합니다.
        if (activeMode.current === "confirm") {
          queuedAlerts.current.push({ options, resolve });
          return;
        }
        const previous = resolveRequest.current;
        open(options, "alert", () => resolve());
        previous?.(true);
      }),
    [open],
  );

  useEffect(() => {
    if (!request) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // 확인창은 실수로 진행하지 않도록 취소에, 안내창은 하나뿐인 확인 버튼에 포커스를 둡니다.
    (cancelButton.current ?? acceptButton.current)?.focus({ preventScroll: true });
    // Esc는 맨 위의 이 창만 닫습니다. 먼저 받는 단계(capture)에서 받아 멈춰, 아래 시트(구독 관리 등)까지 함께 닫히지 않게 합니다.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      finish(null);
    };
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("keydown", closeOnEscape, true);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [request, finish]);

  const icon: IconName = request?.icon ?? TONE_ICONS[request?.tone ?? "danger"];

  return (
    <NotificationContext.Provider value={{ confirm, choose, alert }}>
      {children}
      {request &&
        createPortal(
          <div
            className="r-dialog-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) finish(null);
            }}
          >
            <section
              className={`r-dialog r-dialog--${request.tone ?? "danger"}`}
              role={request.mode === "confirm" ? "alertdialog" : "dialog"}
              aria-modal="true"
              aria-labelledby="notification-dialog-title"
              aria-describedby={
                request.detail
                  ? "notification-dialog-message notification-dialog-detail"
                  : "notification-dialog-message"
              }
            >
              <span className="r-dialog__icon">
                <Icon name={icon} />
              </span>
              <h2 id="notification-dialog-title" className="r-dialog__title">
                {request.title}
              </h2>
              <p id="notification-dialog-message" className="r-dialog__message">
                {request.message}
              </p>
              {request.detail && (
                <div className="r-dialog__detail" id="notification-dialog-detail">
                  <span>{request.detail.label}</span>
                  <b>{request.detail.value}</b>
                </div>
              )}
              <div className={`r-dialog__actions${request.mode === "alert" ? " is-alert" : ""}`}>
                {request.mode === "confirm" && (
                  <button ref={cancelButton} type="button" className="r-dialog__cancel" onClick={() => finish(false)}>
                    {request.cancelLabel ?? "취소"}
                  </button>
                )}
                <button type="button" ref={acceptButton} className="r-dialog__accept" onClick={() => finish(true)}>
                  {request.confirmLabel ?? (request.mode === "confirm" ? "확인" : "확인했어요")}
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </NotificationContext.Provider>
  );
}

/** App과 하위 화면에서 같은 확인·안내 대화상자를 호출합니다. */
export function useNotificationDialog() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error("NotificationDialogProvider 안에서 사용해야 합니다.");
  return context;
}
