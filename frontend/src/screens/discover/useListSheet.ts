import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  type WheelEvent,
} from "react";

/** 목록 판 상태: 지도 아래에 몇 곳만 보이는 "peek"과 위쪽 바 아래까지 올려 목록을 다 보는 "expanded"입니다. */
export type ListSheetState = "peek" | "expanded";

/** 이만큼 끌어야(px) 누르기가 아니라 끌기로 봅니다. */
const DRAG_START = 10;
/** 이만큼 끌고 놓으면(px) 올리거나 내립니다. 덜 끌면 제자리로 돌아갑니다. */
const DRAG_COMMIT = 40;
/** 화면이 낮거나 지도 위에 안내가 길어도 목록 판이 이만큼(px)은 보이게 합니다(지도 아래쪽을 조금 덮음). */
const MIN_PEEK_HEIGHT = 150;
/** 내려 둔 판과 지도 카드 사이 틈(px). 판의 둥근 윗모서리와 그림자가 지도에 붙어 보이지 않게 합니다. */
const PEEK_GAP = 12;

/**
 * 발견 · 내 지도의 지도 아래 목록을 "위로 끌어올리는 판"으로 만듭니다(2026-12-23 사용자 결정: 지도 크기와 아래 목록이 조금 보이는 지금 모습은 두되,
 * 화면을 아래로 내리는 대신 목록을 위로 올려서 봄). 화면(root)은 스크롤하지 않고, 판(sheet)은 위쪽 바 아래부터 탭 위까지를 차지한 채
 * peek일 때만 지도 카드 아래로 내려가 있습니다(CSS 변수 --sheet-top · --sheet-peek, styles/screens/discover.css .r-discover-sheet).
 *
 * - 올리기: peek에서 판 어디든 위로 끌거나, 판 머리(손잡이 · "모두 보기")를 누르거나, 마우스 휠을 아래로 굴립니다.
 * - 내리기: 판 머리를 아래로 끌거나 누르거나, 목록 맨 위에서 휠을 위로 굴립니다. 올린 동안 목록은 판 안에서 스크롤됩니다.
 *
 * enabled가 false면(검색 결과 목록 · 빈 화면처럼 판을 쓰지 않을 때) 아무것도 하지 않습니다.
 */
export function useListSheet({
  enabled,
  root,
  anchor,
  topBar = ".r-topbar",
}: {
  enabled: boolean;
  /** 화면 틀(판의 위치 기준). 올린 판은 이 안의 topBar 아래에서 시작합니다. */
  root: RefObject<HTMLElement | null>;
  /** peek일 때 판은 이 아래에서 시작합니다(발견은 지도 카드, 내 지도는 지도 아래 수 칸). */
  anchor: RefObject<HTMLElement | null>;
  /** 올린 판이 이 요소 아래에서 시작합니다(root 안에서 찾는 선택자). 발견은 위쪽 바, 내 지도는 범위 칩 줄입니다. */
  topBar?: string;
}) {
  const [state, setState] = useState<ListSheetState>("peek");
  const [layout, setLayout] = useState<{ top: number; peek: number } | null>(null);
  // 자리를 처음 잰 다음 화면부터만 움직임(transition)을 켭니다. 판이 새로 나타날 때(빈 화면 → 목록, 검색 목록 → 지도) 자리를 재느라
  // 올린 자리가 먼저 계산돼, 판이 위에서 내려오는 것처럼 보였기 때문입니다(2026-12-23).
  const [isReady, setIsReady] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; base: number; isActive: boolean } | null>(null);
  // 끌고 난 뒤 손을 뗄 때 따라오는 누르기(click)는 버리게 합니다(끌다가 가게 카드가 눌리지 않게).
  const swallowClick = useRef(false);

  // 위쪽 바 · 검색창 · 제목 · 지도 높이가 바뀌면(글자 크기, 위치 안내, 창 크기) 판 자리를 다시 잽니다.
  useLayoutEffect(() => {
    const rootElement = root.current;
    const barElement = rootElement?.querySelector(topBar);
    const anchorElement = anchor.current;
    if (!enabled || !rootElement || !barElement || !anchorElement) {
      setLayout(null);
      return;
    }
    const measure = () => {
      const rootBox = rootElement.getBoundingClientRect();
      const top = barElement.getBoundingClientRect().bottom - rootBox.top;
      const anchorBottom = anchorElement.getBoundingClientRect().bottom - rootBox.top;
      const sheetHeight = sheet.current?.clientHeight ?? rootBox.height - top;
      const peek = Math.max(0, Math.min(anchorBottom + PEEK_GAP - top, sheetHeight - MIN_PEEK_HEIGHT));
      setLayout((current) => (current && current.top === top && current.peek === peek ? current : { top, peek }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rootElement);
    observer.observe(anchorElement);
    if (anchorElement.previousElementSibling) observer.observe(anchorElement.previousElementSibling);
    return () => observer.disconnect();
  }, [enabled, root, anchor, topBar]);

  useEffect(() => {
    if (!layout) {
      setIsReady(false);
      return;
    }
    const frame = requestAnimationFrame(() => setIsReady(true));
    return () => cancelAnimationFrame(frame);
  }, [layout]);
  // 판을 쓰지 않게 되면(검색 결과 목록 등) 다음에 다시 쓸 때 내려간 상태에서 시작합니다.
  useEffect(() => {
    if (!enabled) setState("peek");
  }, [enabled]);
  // 내리면 목록을 맨 위로 되돌려, 지도 아래에 늘 첫 곳들이 보이게 합니다.
  useEffect(() => {
    if (state === "peek" && body.current) body.current.scrollTop = 0;
  }, [state]);

  const peekOffset = layout?.peek ?? 0;

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (!enabled || event.button !== 0) return;
    // 올린 동안 목록 칸은 스크롤에 쓰므로 판 머리에서만 끕니다.
    if (state === "expanded" && !head.current?.contains(event.target as Node)) return;
    drag.current = { startY: event.clientY, base: state === "peek" ? peekOffset : 0, isActive: false };
  }
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    const element = sheet.current;
    if (!current || !element) return;
    const moved = event.clientY - current.startY;
    if (!current.isActive) {
      if (Math.abs(moved) < DRAG_START) return;
      current.isActive = true;
      element.setPointerCapture(event.pointerId);
      element.classList.add("is-dragging");
    }
    const offset = Math.max(0, Math.min(peekOffset, current.base + moved));
    element.style.transform = `translateY(${offset}px)`;
  }
  function onPointerEnd(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    const element = sheet.current;
    drag.current = null;
    if (!current?.isActive || !element) return;
    element.classList.remove("is-dragging");
    element.style.transform = "";
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 0);
    const moved = event.clientY - current.startY;
    if (moved <= -DRAG_COMMIT) setState("expanded");
    else if (moved >= DRAG_COMMIT) setState("peek");
  }
  function onClickCapture(event: { stopPropagation: () => void; preventDefault: () => void }) {
    if (!swallowClick.current) return;
    event.stopPropagation();
    event.preventDefault();
  }
  function onWheel(event: WheelEvent<HTMLElement>) {
    if (!enabled) return;
    if (state === "peek" && event.deltaY > 0) setState("expanded");
    else if (state === "expanded" && event.deltaY < 0 && (body.current?.scrollTop ?? 0) <= 0) setState("peek");
  }
  const toggle = useCallback(() => setState((current) => (current === "peek" ? "expanded" : "peek")), []);

  const rootStyle = layout
    ? ({ "--sheet-top": `${layout.top}px`, "--sheet-peek": `${layout.peek}px` } as CSSProperties)
    : undefined;

  return {
    state,
    setState,
    /** 자리를 잰 뒤라 올리고 내리는 움직임을 켜도 되는지(판의 is-ready 클래스) */
    isReady,
    toggle,
    sheet,
    head,
    body,
    rootStyle,
    /** 판(section)에 펼쳐 넣는 끌기 · 휠 처리입니다. */
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onClickCapture,
      onWheel,
    },
  };
}
