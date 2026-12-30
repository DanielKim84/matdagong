import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { usePageScrollLock } from "../hooks/usePageScrollLock";

const FOCUSABLE = "button,input,textarea,select,a[href]";
/** 손잡이·제목 줄을 이만큼(px) 넘게 아래로 끌거나, 빠르게(px/ms) 튕기듯 내리면 닫습니다. 덜 내리면 제자리로 돌아갑니다. */
const DRAG_CLOSE_DISTANCE = 100;
const DRAG_CLOSE_SPEED = 0.6;
/** 빠르게 쓸어내려 닫을 때도 이만큼(px)은 내려야 합니다(살짝 스친 손길에 닫히지 않게). */
const DRAG_FLICK_MIN_DISTANCE = 30;
/** 닫을 때 시트가 아래로 내려가는 시간(ms). ui.css .r-sheet-backdrop의 어둠 걷히는 시간과 맞춥니다. */
const SLIDE_CLOSE_MS = 260;

/**
 * 아래에서 올라오는 공통 시트입니다. 열려 있는 동안 뒤 화면 스크롤을 잠그고, Esc로 닫고, Tab 포커스를 시트 안에 가두며,
 * 닫히면 열기 전에 포커스가 있던 요소로 돌려보냅니다. 위쪽 손잡이(ㅡ)나 제목 줄을 아래로 끌면 시트가 따라 내려오고, 충분히 내리면
 * 끝까지 스르륵 내려간 뒤 닫힙니다(바깥 누르기·Esc도 같음).
 * - variant="plain": 공통 바탕·손잡이·제목 줄 모양 없이 열고 닫는 동작만 씁니다. 모양은 backdropClassName·className으로 줍니다.
 * - header: 기본 제목 줄(제목 + 닫기 버튼) 대신 그릴 머리 부분. 이때 title은 화면 읽기용 이름으로만 씁니다.
 * - closeGuard: 닫아도 되는지 먼저 묻습니다(쓰던 글이 있는 신고 시트, hooks/useDiscardGuard). 바깥 누르기·끌어 내리기·Esc·숨은 닫기
 *   버튼이 닫기 전에 부르고, false면 시트를 제자리에 둡니다. 시트 안 버튼이 onClose를 바로 부르는 길은 묻지 않습니다.
 */
export default function Sheet({
  title,
  onClose,
  children,
  className = "",
  variant = "default",
  backdropClassName = "",
  header,
  closeGuard,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  variant?: "default" | "plain";
  backdropClassName?: string;
  header?: ReactNode;
  closeGuard?: () => Promise<boolean>;
}) {
  const panel = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const guardRef = useRef(closeGuard);
  guardRef.current = closeGuard;
  // 손잡이 끌기: 시작 위치·끈 거리·시작 시각(빠르게 튕겨 내렸는지 보려고)
  const drag = useRef<{ startY: number; distance: number; startedAt: number } | null>(null);
  const isClosing = useRef(false);
  // 내려가며 닫기 타이머. 그사이 시트 안 버튼이 onClose를 불러 시트가 사라지면 지워서 onClose가 두 번 불리지 않게 합니다
  // (뒤로 가기를 부르는 시트면 두 번 돌아갈 수 있음).
  const closeTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );
  // Esc 처리기는 처음 한 번만 등록하므로, 내려가며 닫기를 ref로 읽습니다.
  const slideCloseRef = useRef(onClose);
  usePageScrollLock(true);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus({ preventScroll: true });
    function trapFocus(event: KeyboardEvent) {
      // 창이 겹쳐 열려 있으면(지도 목록 위 마커 안내 등) 맨 위 창만 키를 받습니다.
      const sheets = document.querySelectorAll(".sheet");
      if (sheets[sheets.length - 1] !== panel.current) return;
      if (event.key === "Escape") slideCloseRef.current();
      if (event.key !== "Tab") return;
      const items = panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!items?.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", trapFocus);
    return () => {
      document.removeEventListener("keydown", trapFocus);
      previous?.focus({ preventScroll: true });
    };
  }, []);
  const isPlain = variant === "plain";

  function startDrag(event: PointerEvent<HTMLElement>) {
    // 제목 줄 안 버튼(시트마다 넣는 머리의 단추 등)은 그대로 눌리게 둡니다.
    if (isPlain || isClosing.current || (event.target as HTMLElement).closest(FOCUSABLE)) return;
    drag.current = { startY: event.clientY, distance: 0, startedAt: performance.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (panel.current) panel.current.style.transition = "none";
  }
  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (!drag.current || !panel.current) return;
    drag.current.distance = Math.max(0, event.clientY - drag.current.startY);
    panel.current.style.transform = `translateY(${drag.current.distance}px)`;
  }
  function endDrag() {
    const current = drag.current;
    drag.current = null;
    if (!current || !panel.current) return;
    const speed = current.distance / Math.max(1, performance.now() - current.startedAt);
    if (
      current.distance > DRAG_CLOSE_DISTANCE ||
      (current.distance > DRAG_FLICK_MIN_DISTANCE && speed > DRAG_CLOSE_SPEED)
    ) {
      void slideClose();
      return;
    }
    panel.current.style.transition = "transform 0.18s ease-out";
    panel.current.style.transform = "";
  }
  /**
   * 시트를 아래로 끝까지 내린 뒤(SLIDE_CLOSE_MS) 닫습니다. 끌어 내리기·바깥 누르기·Esc가 씁니다.
   * 시트 안 버튼(취소·저장 등)은 각 화면이 onClose를 바로 부르므로 내려가는 모습 없이 닫힙니다.
   */
  async function slideClose() {
    const sheet = panel.current;
    if (!sheet || isClosing.current) return;
    if (guardRef.current) {
      // 끌어 내리다 놓았으면 제자리로 올려 둔 채 묻습니다.
      sheet.style.transition = "transform 0.18s ease-out";
      sheet.style.transform = "";
      if (!(await guardRef.current()) || isClosing.current) return;
    }
    isClosing.current = true;
    sheet.style.transition = `transform ${SLIDE_CLOSE_MS}ms ease-in`;
    sheet.style.transform = "translateY(100%)";
    sheet.parentElement?.classList.add("is-closing");
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      closeRef.current();
    }, SLIDE_CLOSE_MS);
  }
  /** 내려가는 모습 없이 닫습니다(전체 화면 variant="plain"의 Esc, 숨은 닫기 버튼). 닫아도 되는지는 똑같이 먼저 묻습니다. */
  async function closeNow() {
    if (!guardRef.current || (await guardRef.current())) closeRef.current();
  }
  slideCloseRef.current = () => void (isPlain ? closeNow() : slideClose());
  const dragHandlers = isPlain
    ? {}
    : { onPointerDown: startDrag, onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag };

  return (
    <div
      className={`${isPlain ? "" : "r-sheet-backdrop"} ${backdropClassName}`}
      onClick={() => slideCloseRef.current()}
    >
      <section
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // "sheet"는 모양이 아니라 usePageScrollLock이 시트 안 스크롤을 허용할 때 찾는 표시입니다.
        className={`sheet ${isPlain ? "" : "r-sheet"} ${className}`}
        onClick={(event) => event.stopPropagation()}
      >
        {!isPlain && (
          <div className="r-sheet__grip" {...dragHandlers} aria-hidden="true">
            <span />
          </div>
        )}
        {header ?? (
          <header className="r-sheet__head" {...dragHandlers}>
            <h2 className="r-sheet__title">{title}</h2>
            {/* 보드(10-02·10-03·18-03)처럼 눈에 보이는 × 없이 손잡이만 둡니다. 닫기는 바깥 누르기·Esc·취소 버튼이고,
                화면 읽기·키보드용 닫기 버튼만 숨겨 둡니다. */}
            <button type="button" className="visually-hidden" onClick={() => void closeNow()}>
              닫기
            </button>
          </header>
        )}
        {children}
      </section>
    </div>
  );
}
