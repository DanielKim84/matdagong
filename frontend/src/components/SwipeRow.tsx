import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useSwipe } from "../hooks/useSwipe";
import Icon, { type IconName } from "./Icon";

/** 꾹 누르기로 동작 버튼을 여는 시간(ms)과, 그동안 손가락이 이만큼(px) 넘게 움직이면 스크롤·밀기로 봅니다. */
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 10;
/** 밀거나 꾹 누른 직후의 클릭은 줄을 여는 클릭으로 치지 않습니다. */
const AFTER_GESTURE_MS = 400;

/**
 * 왼쪽으로 밀거나 꾹 누르면(0.5초) 줄이 비켜나며 오른쪽 동작 버튼(예: "지우기")이 드러나는 목록 줄입니다(알림 07-03,
 * 기록할 곳 13-03, 내 맛집 모음의 내 기록 목록이 같이 씀). 오른쪽으로 밀거나 줄 본문을 누르면 닫히고, 키보드로 동작 버튼에 오면(탭 이동) 같은
 * 모양으로 드러납니다. 한 번에 한 줄만 열리도록 열림 상태(isOpen)는 목록이 들고 있습니다.
 * children은 줄 본문이고 mainClassName으로 본문 칸의 모양을 정합니다. 보이지 않는 동작이라 목록 끝에 안내 한 줄을 둡니다.
 */
export default function SwipeRow({
  isOpen,
  onOpenChange,
  action,
  className = "",
  mainClassName = "",
  children,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  action: { label: string; icon: IconName; ariaLabel: string; onClick: () => void; isDisabled?: boolean };
  className?: string;
  mainClassName?: string;
  children: ReactNode;
}) {
  const gestureAt = useRef(0);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const swipe = useSwipe({
    threshold: 40,
    onLeft: () => {
      gestureAt.current = Date.now();
      onOpenChange(true);
    },
    onRight: () => {
      gestureAt.current = Date.now();
      onOpenChange(false);
    },
  });

  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }

  // 누르는 중에 목록이 바뀌어 줄이 사라지면 꾹 누르기 타이머를 지웁니다(사라진 줄에 onOpenChange(true)가 불리지 않게).
  useEffect(
    () => () => {
      if (press.current) window.clearTimeout(press.current.timer);
    },
    [],
  );

  return (
    <li
      className={`r-swipe-row${isOpen ? " is-open" : ""} ${className}`.trim()}
      onPointerDown={(event: PointerEvent<HTMLLIElement>) => {
        swipe.onPointerDown(event);
        cancelPress();
        const timer = window.setTimeout(() => {
          press.current = null;
          gestureAt.current = Date.now();
          navigator.vibrate?.(10);
          onOpenChange(true);
        }, LONG_PRESS_MS);
        press.current = { x: event.clientX, y: event.clientY, timer };
      }}
      onPointerMove={(event: PointerEvent<HTMLLIElement>) => {
        const from = press.current;
        if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > LONG_PRESS_SLOP_PX) cancelPress();
      }}
      onPointerUp={(event: PointerEvent<HTMLLIElement>) => {
        cancelPress();
        swipe.onPointerUp(event);
      }}
      onPointerCancel={() => {
        cancelPress();
        swipe.onPointerCancel();
      }}
      // 휴대폰에서 꾹 누를 때 뜨는 길게 누르기 메뉴를 막습니다.
      onContextMenu={(event: MouseEvent) => event.preventDefault()}
    >
      <div
        className={`r-swipe-row__main ${mainClassName}`.trim()}
        onClickCapture={(event) => {
          // 민 직후의 클릭은 버리고, 열린 줄을 누르면 본문 동작 대신 닫기만 합니다.
          if (Date.now() - gestureAt.current < AFTER_GESTURE_MS || isOpen) {
            event.stopPropagation();
            event.preventDefault();
            if (isOpen && Date.now() - gestureAt.current >= AFTER_GESTURE_MS) onOpenChange(false);
          }
        }}
      >
        {children}
      </div>
      <button
        type="button"
        className="r-swipe-row__action"
        aria-label={action.ariaLabel}
        disabled={action.isDisabled}
        onFocus={() => onOpenChange(true)}
        onClick={action.onClick}
      >
        <Icon name={action.icon} />
        {action.label}
      </button>
    </li>
  );
}
