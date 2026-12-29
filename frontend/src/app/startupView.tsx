/**
 * 앱 시작 단계 화면입니다. React를 그리기 전 상태 안내·오류는 DOM으로 직접 만들고,
 * 로그인 확인이 끝나면 가입 여부에 따라 소개 → 가입 → 앱 순서로 그립니다.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { MembershipStatus } from "../services/auth";
import { accountIdFromAccessToken } from "../utils/accessToken";
import { onboardingCompletedKey, readStorage, writeStorage } from "../utils/storage";
import App from "./App";
import GuestApp from "./GuestApp";
import { logout, readReturnHash } from "./signIn";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * 세로 로고(입체 심볼 + 맛다공 글자, 보드 02-01·02-03)입니다. 한 줄 소개는 접속 중 화면만 붙입니다.
 * 심볼은 흰 바탕이 깔린 앱 아이콘(app-icon.png) 대신 투명 입체 심볼을 써서 로고 뒤에 옅은 네모가 비치지 않게 합니다.
 */
function brandBlock(withTagline: boolean): HTMLElement {
  const brand = element("div", "auth-start-brand");
  const symbol = element("img", "auth-start-brand__symbol");
  symbol.src = "/assets/brand/brand-symbol-3d.png";
  symbol.alt = "";
  const name = element("h1", "auth-start-brand__name", "맛다공");
  brand.append(symbol, name);
  if (withTagline) brand.append(element("p", "auth-start-brand__tagline", "맛있는 순간을 함께하는 사람들"));
  return brand;
}

function showPanel(className: string, ...children: HTMLElement[]): void {
  const root = document.getElementById("root");
  if (!root) return;
  const panel = element("main", `auth-start-screen ${className}`);
  panel.append(...children);
  root.replaceChildren(panel);
}

/**
 * 앱을 그리기 전 접속 중 화면입니다(보드 02-01). 세로 로고 아래 프라이팬 캐릭터 장면을 깔고,
 * 둥글게 올라온 흰 판에 안내 문구와 오가는 코랄 진행 막대를 둡니다.
 */
export function showStartupStatus(): void {
  const scene = element("div", "auth-start-scene");
  scene.setAttribute("aria-hidden", "true");
  scene.append(element("span", "auth-start-scene__character"));
  const status = element("section", "auth-start-status");
  status.setAttribute("role", "status");
  const progress = element("span", "auth-start-progress");
  progress.setAttribute("aria-hidden", "true");
  progress.append(element("i"));
  status.append(
    element("h2", "", "계정을 확인하고 있어요"),
    element("p", "auth-start-message", "잠시만 기다려 주세요."),
    progress,
  );
  showPanel("is-loading", brandBlock(true), scene, status);
}

/** 로그인을 이어 가지 못했을 때의 화면입니다(보드 02-03). 다시 로그인하면 돌아갈 화면을 기억한 채 처음부터 시작합니다. */
export function showSignInError(): void {
  const alert = element("span", "auth-start-alert", "!");
  alert.setAttribute("aria-hidden", "true");
  const message = element("p", "auth-start-message");
  for (const [index, line] of [
    "네트워크 연결이 원활하지 않거나",
    "일시적으로 인증에 문제가 발생했어요.",
    "다시 로그인해 주세요.",
  ].entries()) {
    if (index > 0) message.append(element("br"));
    message.append(line);
  }
  const retry = element("button", "auth-start-retry", "다시 로그인");
  retry.type = "button";
  retry.addEventListener("click", () => {
    window.location.assign(`/${readReturnHash()}`);
  });
  const body = element("section", "auth-start-error__body");
  body.setAttribute("role", "alert");
  body.append(alert, element("h2", "", "로그인할 수 없어요"), message);
  showPanel("auth-start-error", brandBlock(false), body, retry);
}

/** 가입 화면 기록 칸 표시입니다. 소개 → 가입을 기록 한 칸으로 올려, 가입 첫 단계에서 뒤로가기를 누르면 소개로 돌아갑니다. */
const SIGNUP_STATE_KEY = "matdagongSignup";

function isSignupEntry(): boolean {
  return (window.history.state as Record<string, unknown> | null)?.[SIGNUP_STATE_KEY] === true;
}

/** 로그인 없이 공유 링크 화면을 그립니다(app/GuestApp). 가입하기를 누르면 그 화면에서 로그인으로 떠납니다. */
export function renderGuest(root: HTMLElement): void {
  createRoot(root).render(
    <StrictMode>
      <GuestApp />
    </StrictMode>,
  );
}

/** 가입한 계정은 바로 앱을, 아직 가입하지 않은 계정은 서비스 소개(계정별 한 번)와 가입 화면을 먼저 그립니다. */
export async function renderMatdagong(
  root: HTMLElement,
  accessToken: string,
  membership: MembershipStatus,
): Promise<void> {
  const reactRoot = createRoot(root);
  // 가입을 마치면 가입 화면에서 정한 닉네임으로 앱을 그립니다(가입 전 계정 이름은 비어 있을 수 있음).
  const renderApp = (displayName = membership.displayName ?? "") =>
    reactRoot.render(
      <StrictMode>
        <App
          accessToken={accessToken}
          displayName={displayName}
          loginProviders={membership.loginProviders}
          onLogout={() => void logout()}
        />
      </StrictMode>,
    );
  if (membership.registered) {
    renderApp();
    return;
  }
  // 소개·가입 화면은 가입하지 않은 계정만 보므로 그때만 받습니다(받는 동안은 접속 중 화면 그대로, 실패하면 main.tsx가 로그인 오류 화면).
  const [{ default: IntroScreen }, { default: SignupScreen }] = await Promise.all([
    import("../screens/onboarding/IntroScreen"),
    import("../screens/onboarding/SignupScreen"),
  ]);
  // 소개·가입 단계는 주소를 바꾸지 않고 이동 기록만 쌓습니다(소개 쪽·가입 단계는 useHistoryStep, 소개 → 가입은 여기).
  // 가입 기록 칸에서 뒤로 가면 소개를 다시 그리고, 앞으로 가기로 가입에 다시 들어오면 소개로 되돌립니다.
  let isSignupShown = false;
  const followHistory = () => {
    if (isSignupShown && !isSignupEntry()) renderIntro();
    else if (!isSignupShown && isSignupEntry()) window.history.back();
  };
  window.addEventListener("popstate", followHistory);
  // 가입을 마치면 가입 기록 칸까지 되감고 앱을 그려, 앱에서 뒤로가기가 가입 화면 기록에 걸리지 않게 합니다.
  const startApp = (displayName: string) => {
    window.removeEventListener("popstate", followHistory);
    if (!isSignupEntry()) {
      renderApp(displayName);
      return;
    }
    window.addEventListener("popstate", () => renderApp(displayName), { once: true });
    window.history.back();
  };
  // 서비스 소개는 공통 계정 UUID를 붙인 키로 계정별 한 번만 보여줍니다. 가입 1단계의 뒤로 버튼으로는 다시 볼 수 있습니다.
  const onboardingKey = onboardingCompletedKey(accountIdFromAccessToken(accessToken));
  const renderIntro = () => {
    isSignupShown = false;
    reactRoot.render(
      <StrictMode>
        <IntroScreen
          onComplete={() => {
            writeStorage(onboardingKey, "true", "local");
            renderSignup();
          }}
        />
      </StrictMode>,
    );
  };
  const renderSignup = () => {
    // 새로고침으로 이미 가입 기록 칸이면 그대로 쓰고, 아니면 한 칸 올립니다.
    if (!isSignupEntry()) window.history.pushState({ ...(window.history.state ?? {}), [SIGNUP_STATE_KEY]: true }, "");
    isSignupShown = true;
    reactRoot.render(
      <StrictMode>
        <SignupScreen
          accessToken={accessToken}
          displayName={membership.displayName ?? ""}
          email={membership.email ?? ""}
          profileImageUrl={membership.profileImageUrl}
          onBack={() => window.history.back()}
          onComplete={startApp}
        />
      </StrictMode>,
    );
  };
  if (readStorage(onboardingKey, "local") === "true") renderSignup();
  else renderIntro();
}
