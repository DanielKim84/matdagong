/**
 * 지도(MapCanvas)에 올리는 마커 DOM을 만듭니다. 카카오 CustomOverlay가 DOM 요소를 받으므로 React 대신 직접 만들고,
 * 모양은 mapMarkerArt.ts의 SVG 원본과 app.css의 마커 규칙을 BrandAssets의 미리 보기와 함께 씁니다.
 */
import type { MapMarker } from "../models/map";
import { avatarSource } from "../utils/profileMedia";
import { CHARACTER_SHEET, characterViewBox } from "./MascotArt";
import { LOCK_BADGE_SVG, MARKER_SHELL_PATH, TRUST_BADGE_SVG, symbolMarkerHtml } from "./mapMarkerArt";

const SVG_NS = "http://www.w3.org/2000/svg";
/**
 * 이 배율부터 서버가 개별 핀 대신 묶음 마커만 보냅니다(숫자가 클수록 넓게 봄). 발견·내 지도 모두 서버가 같은 값으로 묶어 보내므로
 * (장소 모듈 MapPinGrid.CLUSTER_LEVEL) 함께 바꿉니다. 지도는 목록에서 고른 곳으로 옮길 때 이보다 한 단계 당겨 핀이 보이게 합니다.
 */
export const CLUSTER_LEVEL = 7;

/** 넓게 볼 때(CLUSTER_LEVEL 이상) 가까운 맛집을 묶어 수만 보여 주는 동그라미입니다. 누르면 할 일은 부르는 쪽이 붙입니다. */
export function createClusterMarker(count: number): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "map-cluster-marker";
  button.setAttribute("aria-label", `맛집 ${count}곳이 모인 곳`);
  button.textContent = String(count);
  return button;
}

/** 핀 가운데에 넣을 맛객 사진, 없으면 관계별 포즈의 맛다공 캐릭터입니다. */
function markerFace(role: "subscribed" | "other" | "own", taster: NonNullable<MapMarker["face"]>): HTMLElement {
  const face = document.createElement("span");
  face.className = "taster-map-marker-face";
  const photo = avatarSource(taster.avatar);
  if (photo) {
    const image = document.createElement("img");
    image.src = photo;
    image.alt = "";
    face.append(image);
    return face;
  }
  const roleVariant = role === "subscribed" ? 4 : role === "own" ? taster.avatarVariant : 1;
  const avatar = document.createElementNS(SVG_NS, "svg");
  avatar.setAttribute("viewBox", characterViewBox(roleVariant || 1));
  avatar.setAttribute("aria-hidden", "true");
  avatar.setAttribute("preserveAspectRatio", "xMidYMid slice");
  const sprite = document.createElementNS(SVG_NS, "image");
  sprite.setAttribute("href", CHARACTER_SHEET.url);
  sprite.setAttribute("width", String(CHARACTER_SHEET.width));
  sprite.setAttribute("height", String(CHARACTER_SHEET.height));
  avatar.append(sprite);
  face.append(avatar);
  return face;
}

// 얼굴을 모르는 핀(맛객 정보를 못 받음)도 그릴 수 있게 쓰는 기본 얼굴입니다.
const FALLBACK_FACE: NonNullable<MapMarker["face"]> = { name: "맛객", avatar: "", avatarVariant: 1 };

/** 기호 마커의 화면 읽기용 이름 앞말입니다. */
const SYMBOL_LABELS = { liked: "가볼 곳", visited: "다녀온 곳" } as const;

/**
 * 장소 하나의 마커 버튼입니다. 구독·다른 맛객·내 기록은 맛객 핀으로, 가볼 곳·다녀온 곳은 기호 마커로 그립니다. 핀 가운데 얼굴과
 * 표식은 부르는 쪽이 정해 넘깁니다(발견은 서버가 고른 얼굴: 구독한 맛객 → 믿고 가는 맛객 → 최신, 장소 모듈 TasterAffinity.faceOrder).
 * 누르면 할 일은 부르는 쪽이 붙입니다.
 */
export function createPlaceMarker(marker: MapMarker): HTMLButtonElement {
  const kind = marker.kind;
  const button = document.createElement("button");
  button.type = "button";
  if (kind === "liked" || kind === "visited") {
    button.className = `map-category-marker map-category-marker--${kind}`;
    button.setAttribute("aria-label", `${SYMBOL_LABELS[kind]} ${marker.name}`);
    button.innerHTML = symbolMarkerHtml(kind);
    return button;
  }

  const markerTaster = marker.face ?? FALLBACK_FACE;
  const trusted = kind !== "own" && !!marker.trusted;
  // 내 기록은 공개·나만 보기 모두 내 기록 갈래라 같은 파랑 핀(app.css)이고, 나만 보기만 자물쇠 표식으로 구분합니다.
  const isPrivateOwn = kind === "own" && !!marker.isPrivate;
  button.className = `taster-map-marker taster-map-marker--${kind}${isPrivateOwn ? " is-private" : ""}`;
  const owner =
    kind === "own"
      ? isPrivateOwn
        ? "나만 보는 내 기록"
        : "내가 등록한"
      : kind === "other"
        ? `구독하지 않은 ${markerTaster.name} 맛객이 추천한`
        : `${markerTaster.name} 맛객이 추천한`;
  const trustNote = trusted ? ", 믿고 가는 맛객의 기록" : "";
  button.setAttribute("aria-label", `${owner} ${marker.name}${trustNote}`);

  const shell = document.createElementNS(SVG_NS, "svg");
  shell.setAttribute("class", "taster-map-marker-shell");
  shell.setAttribute("viewBox", "0 0 43 53");
  shell.setAttribute("aria-hidden", "true");
  const shellPath = document.createElementNS(SVG_NS, "path");
  shellPath.setAttribute("d", MARKER_SHELL_PATH);
  shell.append(shellPath);
  button.append(shell, markerFace(kind, markerTaster));

  // 표식은 오른쪽 위에 하나만 둡니다. 구독 중인 믿고 가는 맛객은 하트 자리에 같은 색 별을 넣습니다.
  // 공개한 내 기록은 표식 없이 두고, 나만 보는 내 기록만 자물쇠를 붙입니다.
  if (kind === "subscribed" || isPrivateOwn) {
    const badge = document.createElement("span");
    badge.className = "taster-map-marker-badge";
    badge.setAttribute("aria-hidden", "true");
    if (isPrivateOwn) badge.innerHTML = LOCK_BADGE_SVG;
    else if (kind === "subscribed" && trusted) badge.innerHTML = TRUST_BADGE_SVG;
    else badge.textContent = "♥";
    button.append(badge);
  }
  // 구독하지 않은 믿고 가는 맛객은 눈에 잘 띄도록 주황 바탕 별을 붙입니다.
  if (kind === "other" && trusted) {
    const trustBadge = document.createElement("span");
    trustBadge.className = "taster-map-marker-trust";
    trustBadge.setAttribute("aria-hidden", "true");
    trustBadge.innerHTML = TRUST_BADGE_SVG;
    button.append(trustBadge);
  }
  return button;
}
