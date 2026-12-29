/**
 * 로그인 없이 보기(공유 링크로 들어온 사람)의 공통 값입니다. 정한 범위(docs/planned-features.md 2-5, 2026-12-16):
 * 링크로 연 맛집 상세·맛객 프로필과 그 안에서 누른 맛집·맛객만 보고, 탭·저장·구독·신고는 가입한 뒤에 씁니다.
 */
import { ROUTE_ID_PATTERN } from "./navigation";
import { createContext, useContext } from "react";
import type { Screen } from "../models/place";

/**
 * 밖으로 보내는 공유 주소의 경로 이름과 앱 안 화면의 짝입니다(맛집 상세 /place/<id>, 맛객 프로필 /taster/<id>).
 * 휴대폰 앱 링크(iOS 유니버설 링크 · Android 앱 링크)와 카카오톡 미리보기는 주소의 # 뒤를 읽지 못하므로, 공유 주소는 # 없는
 * 경로로 보냅니다(2026-12-16). 배포 서버가 이 경로에도 index.html을 돌려주는 설정과, 앱 출시 때 앱 링크 설정 파일
 * (apple-app-site-association · assetlinks.json)의 경로를 이 값과 맞춥니다(docs/roadmap.md 출시 준비 · 앱 출시 뒤).
 */
const SHARE_PATHS = { place: "place", profile: "taster" } as const satisfies Partial<Record<Screen, string>>;
type SharedScreen = keyof typeof SHARE_PATHS;
const SHARED_SCREENS = Object.keys(SHARE_PATHS) as SharedScreen[];

/** 로그인 없이 볼 수 있는 화면은 공유 링크로 여는 화면과 같습니다. 이 밖으로 가려 하면 가입 안내 시트를 엽니다(app/navigation setNavigationGuard). */
export const GUEST_SCREENS: readonly Screen[] = SHARED_SCREENS;

/**
 * 토큰 없이 들어온 주소가 둘러보기로 열 화면인지 봅니다(main.tsx). 아이디 모양은 signIn의 돌아올 주소 규칙(SAFE_RETURN_HASH)과
 * 같은 ROUTE_ID_PATTERN입니다. 그 밖의 주소는 지금처럼 바로 로그인으로 보냅니다.
 */
const GUEST_ENTRY_HASH = new RegExp(`^#(${GUEST_SCREENS.join("|")})/${ROUTE_ID_PATTERN}$`);

export function isGuestEntryHash(hash: string): boolean {
  return GUEST_ENTRY_HASH.test(hash);
}

/** 맛집 상세 · 맛객 프로필을 밖으로 보내는 공유 주소입니다(utils/placeLinks의 공유 버튼). */
export function sharedUrl(screen: SharedScreen, id: string): string {
  return `${window.location.origin}/${SHARE_PATHS[screen]}/${encodeURIComponent(id)}`;
}

/**
 * 공유 주소(/place/<id> · /taster/<id>)로 들어오면 주소창을 앱 안 경로(/#place/<id> · /#profile/<id>)로 바꿔 둡니다(main.tsx가 맨 먼저 부름).
 * 그 뒤로는 로그인 여부와 상관없이 지금까지처럼 해시 경로 하나로 화면을 고르고, 로그인 뒤 돌아올 주소도 같은 해시로 기억합니다.
 */
export function openSharedPath(): void {
  const [, pathName, id] = /^\/([a-z]+)\/([^/]+)\/?$/.exec(window.location.pathname) ?? [];
  const screen = SHARED_SCREENS.find((key) => SHARE_PATHS[key] === pathName);
  if (!screen || !id) return;
  window.history.replaceState(null, "", `/${window.location.search}#${screen}/${id}`);
}

/** 둘러보기 중일 때만 값이 있습니다. 로그인한 앱에서는 null이라 화면은 이 값으로 둘러보기인지 압니다. */
export type GuestAccess = {
  /** 가입 안내 시트를 엽니다. 하트·구독·신고처럼 로그인이 필요한 버튼과 맨 위 로고가 부릅니다. */
  openJoin: () => void;
};

export const GuestContext = createContext<GuestAccess | null>(null);

export function useGuest(): GuestAccess | null {
  return useContext(GuestContext);
}
