import { useId } from "react";

/** 화면 곳곳에서 쓰는 선 아이콘(24×24, 선 굵기는 CSS --icon-stroke)입니다. 아이콘 모양은 ICON_SHAPES에 이름별로 둡니다. */
export type IconName =
  | "home"
  | "search"
  | "plus"
  | "bell"
  | "user"
  | "back"
  | "close"
  | "chevron"
  | "chevron-down"
  | "info"
  | "logout"
  | "copy"
  | "coins"
  | "paw"
  | "globe"
  | "crown"
  | "record-pencil"
  | "tag"
  | "user-plus"
  | "rotate-ccw"
  | "file-text"
  | "utensils"
  | "pin-off-solid"
  | "external"
  | "alert"
  | "heart"
  | "bookmark"
  | "share"
  | "pin"
  | "clock"
  | "settings"
  | "filter"
  | "locate"
  | "camera"
  | "check"
  | "fork"
  | "coffee"
  | "book"
  | "message"
  | "image"
  | "route"
  | "sparkle"
  | "map"
  | "list"
  | "more"
  | "megaphone"
  | "phone"
  | "pencil"
  | "seal-check"
  | "pin-off"
  | "undo"
  | "swap"
  | "help"
  | "navigate"
  | "eye"
  | "trash"
  | "lock"
  | "ban"
  | "car"
  | "view"
  | "people"
  | "store";

const ICON_SHAPES: Record<IconName, string> = {
  home: "m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9",
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0m-2 6 5 5",
  plus: "M12 3v18M3 12h18",
  bell: "M5 9a7 7 0 0 1 14 0v5l2 3H3l2-3V9M9 21h6",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 22v-3a8 8 0 0 1 16 0v3",
  back: "m15 4-8 8 8 8",
  close: "m6 6 12 12M6 18 18 6",
  chevron: "m9 5 7 7-7 7",
  "chevron-down": "m6 9 6 6 6-6",
  logout: "M10 4H5v16h5M15 8l4 4-4 4M9 12h10",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v6M12 7.5h.01",
  tag: "M3 12V3h9l9 9-9 9-9-9ZM8 8h.01",
  // 아래 네 개는 보드에만 있던 모양입니다(2026-11-30). 한 자리에서만 써서 다른 화면의 아이콘은 그대로입니다.
  // 둥근 되돌리기(보드 14-04 "되돌리기"). 맛집 상세의 undo(꺾인 화살표)와 다른 모양입니다.
  "rotate-ccw": "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  // 줄 그은 문서(보드 17-01 "이용약관 · 개인정보")
  "file-text": "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M16 13H8M16 17H8M10 9H8",
  // 포크와 숟가락(보드 07-02 스토리 "맛집 보기")
  utensils: "M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7",
  // 사선이 그어진 채운 핀(보드 18-01 위치 권한 없음). 여기는 핀 몸통만이고, 사선은 Icon이 핀 밖에서 시작해 밖으로 나가게 따로 긋습니다
  // (사선 둘레는 마스크로 비워 핀과 떨어져 보임, 2026-12-04: 사선이 핀 안에서만 뚫려 어색했음).
  "pin-off-solid": "M12 22s-8-7-8-13a8 8 0 1 1 16 0c0 6-8 13-8 13Z",
  "user-plus": "M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 21v-1a8 8 0 0 1 12-6.9M19 14v6M16 17h6",
  paw: "M12 12.2c2.5 0 4.3 2.3 5.3 4.1.9 1.7 0 3.9-2.1 3.9-1.3 0-2-.6-3.2-.6s-1.9.6-3.2.6c-2.1 0-3-2.2-2.1-3.9 1-1.8 2.8-4.1 5.3-4.1ZM3.7 10.4a1.9 2.3 0 1 0 3.8 0 1.9 2.3 0 1 0-3.8 0ZM7.5 6.4a2.1 2.5 0 1 0 4.2 0 2.1 2.5 0 1 0-4.2 0ZM12.3 6.4a2.1 2.5 0 1 0 4.2 0 2.1 2.5 0 1 0-4.2 0ZM16.5 10.4a1.9 2.3 0 1 0 3.8 0 1.9 2.3 0 1 0-3.8 0Z",
  coins:
    "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Zm0 0v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  copy: "M8 8h12v12H8V8ZM16 8V4H4v12h4",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  alert: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v6M12 16.5h.01",
  heart: "M20.8 8.8c0 5.2-8.8 11.2-8.8 11.2S3.2 14 3.2 8.8A4.6 4.6 0 0 1 12 6.5a4.6 4.6 0 0 1 8.8 2.3Z",
  bookmark: "M6 3h12v19l-6-4-6 4V3Z",
  // 내 기록 갈래(나 탭 숫자 칸·내 지도·내 맛집 모음): 뭉툭한 연필(지우개 · 몸통 · 심을 조금씩 떨어뜨린 세 조각). 하트·발바닥처럼
  // 귀여운 채운 그림입니다(SOLID_ICONS). 선으로 그린 동작 아이콘 pencil(편집·기록하기 버튼)과는 따로 둡니다.
  "record-pencil":
    "M16.2 3.3a2.2 2.2 0 0 1 3.1 0l1.4 1.4a2.2 2.2 0 0 1 0 3.1l-1.2 1.2-4.5-4.5ZM13.8 5.7l4.5 4.5-9.2 9.2-4.5-4.5ZM4 15.6l4.4 4.4-4.9 1.4a.8.8 0 0 1-1-1Z",
  // 상자가 아래쪽에 무게가 실려 보여, 전체를 조금 위(2.5~20)로 올려 동그라미 안에서 가운데로 보이게 합니다.
  share: "M12 13.5V2.5m-4 4 4-4 4 4M8 9H5.5v11h13V9H16",
  pin: "M20 9c0 6-8 13-8 13S4 15 4 9a8 8 0 1 1 16 0ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  clock: "M12 7v5l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  settings: "m9 3-1 3-3 1-2 4 2 2v4l3 1 2 3h4l2-3 3-1v-4l2-2-2-4-3-1-1-3H9ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  filter: "M4 6h16M4 18h16M8 3v6M16 15v6",
  // 내 위치(지도 "내 위치로 이동", 지역 선택 "내 위치로 보기", 기록하기 "지금 위치"): 가운데 점이 있는 과녁(보드 05-02).
  // 나침반 침(navigate)은 길찾기·위치 켜기처럼 "가는 방향"에만 씁니다(2026-11-30 통일).
  locate: "M12 1v5M12 18v5M1 12h5M18 12h5M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  camera: "M8 5 10 2h4l2 3h5v16H3V5h5ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  check: "m5 12 4 4L20 5",
  fork: "M4 2v6a3 3 0 0 0 6 0V2M7 2v20M20 22V2c-5 3-5 10 0 10",
  coffee: "M4 8h12v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm12 1h2a3 3 0 0 1 0 6h-2M8 2v3M12 2v3M2 23h18",
  book: "M3 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H3V4ZM21 4h-6a3 3 0 0 0-3 3v14a4 4 0 0 1 4-2h5V4Z",
  message: "M3 3h18v14H9l-6 5V3Z",
  image: "M3 3h18v18H3V3Zm0 13 6-7 6 8 3-4 3 3M17 6h.01",
  route: "m4 4 17 7-8 3-3 8L4 4Z",
  sparkle:
    "m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Zm7 13 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z",
  map: "M3 6.5 9 3l6 3 6-3v14.5L15 21l-6-3-6 3V6.5ZM9 3v15m6-12v15",
  list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  more: "M7 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M21 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  megaphone: "M3 10v4h3l8 5V5l-8 5H3ZM6 14l1.5 5h2.5l-1-4.2M17.5 9a3.5 3.5 0 0 1 0 6M20 6.5a7 7 0 0 1 0 11",
  phone:
    "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.4 2.8a2 2 0 0 1-.6 1.7L7.6 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.7-.6l2.8.4a2 2 0 0 1 1.7 1.9Z",
  lock: "M5 11h14v11H5V11Zm3 0V7a4 4 0 0 1 8 0v4m-4 4v3",
  // 피하고 싶은 조건(보드 15-04의 금지 표시)
  ban: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.6 5.6l12.8 12.8",
  // 공개(프로필 편집의 "공개 프로필입니다" 안내, 보드 15)
  globe:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.5 2.5 3.7 5.5 3.7 9s-1.2 6.5-3.7 9c-2.5-2.5-3.7-5.5-3.7-9S9.5 5.5 12 3Z",
  // 대표(배경 사진의 첫 장, 보드 15-02)와 유료 구독(구독 선택 16-03, 포인트 지갑의 "구독료 내기" 16-04)
  crown: "M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z",
  "seal-check":
    "M12 2.5 14.4 4.3 17.4 4.1 18.2 7 20.7 8.7 19.7 11.5 20.7 14.3 18.2 16 17.4 18.9 14.4 18.7 12 20.5 9.6 18.7 6.6 18.9 5.8 16 3.3 14.3 4.3 11.5 3.3 8.7 5.8 7 6.6 4.1 9.6 4.3 12 2.5ZM8.5 11.5l2.5 2.5 4.5-4.5",
  pencil: "M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4",
  "pin-off": "M20 9c0 6-8 13-8 13S4 15 4 9a8 8 0 1 1 16 0ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0M3 3l18 18",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  swap: "M4 8h15l-4-4M20 16H5l4 4",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.2a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8v.4M12 17h.01",
  navigate: "M3 11 21 3l-8 18-2-8-8-2Z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  trash: "M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V3h6v4",
  car: "M5.5 17H3v-5l2.5-5h13l2.5 5v5h-2.5M9.5 17h5M3 12h18M9.5 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18.5 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  view: "M2 20 8.5 10l4.5 6 2.5-3 6.5 7H2ZM19.5 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0",
  people: "M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M3 21v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6M18 14.5a5.5 5.5 0 0 1 3 4.5v2",
  store: "M4 10v11h16V10M3 10l2-6h14l2 6H3Zm0 0a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M10 21v-5h4v5",
};

/**
 * 선 없이 늘 채워 그리는 아이콘입니다(⋯ 더 보기 점 세 개 포함). 발바닥은 작은 둥근 조각(발가락)이 모인 모양이라 선으로 그리면 무엇인지 안 보여,
 * 지도 마커(mapMarkerArt.ts의 SYMBOL_GLYPHS.visited)와 같은 채운 모양으로 맞춥니다. 내 기록 연필(record-pencil)도 갈래 아이콘끼리 같은 무게로
 * 보이게 채웁니다(겹친 조각이 있으면 evenodd로 뚫림).
 */
const SOLID_ICONS: ReadonlySet<IconName> = new Set<IconName>(["paw", "more", "record-pencil", "pin-off-solid"]);

/** className은 색 이름표 등을 더할 때 씁니다(예: "r-tone--amber", 바탕 없이 색만 넣는 칩 · 제목 아이콘, ui.css). */
export default function Icon({
  name,
  filled = false,
  className,
}: {
  name: IconName;
  filled?: boolean;
  className?: string;
}) {
  const isSolid = SOLID_ICONS.has(name);
  const maskId = useId();
  if (name === "pin-off-solid") {
    // 채운 핀 + 핀 밖에서 밖으로 가로지르는 사선. 사선 둘레(굵은 검은 선 마스크)만큼 핀을 비워 사선이 또렷이 보이게 합니다.
    return (
      <svg className={className ? `icon ${className}` : "icon"} viewBox="0 0 24 24" aria-hidden="true">
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <path d="M3.2 2.6 20.8 20.2" stroke="black" strokeWidth="5.6" strokeLinecap="round" />
        </mask>
        <path d={ICON_SHAPES[name]} fill="currentColor" mask={`url(#${maskId})`} />
        <path d="M3.2 2.6 20.8 20.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      viewBox="0 0 24 24"
      fill={filled || isSolid ? "currentColor" : "none"}
      fillRule={isSolid || filled ? "evenodd" : undefined}
      stroke={isSolid ? "none" : "currentColor"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_SHAPES[name]} />
    </svg>
  );
}
