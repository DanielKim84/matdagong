/** 앱 진입점입니다. 테마·전역 스타일을 적용하고 로그인 상태를 확인한 뒤 앱을 그립니다. */
import { isGuestEntryHash, openSharedPath } from "./app/guestAccess";
import {
  beginSignIn,
  clearPendingSignIn,
  completeSignIn,
  hasSignedInBefore,
  rememberReturnHash,
  restartSignIn,
} from "./app/signIn";
import { renderGuest, renderMatdagong, showSignInError, showStartupStatus } from "./app/startupView";
import { clearStoredAccessToken, getMembership, readStoredAccessToken } from "./services/auth";
import { SESSION_EXPIRING_EVENT, setSessionExpiredHandler } from "./services/http";
import { applyTheme } from "./theme/applyTheme";
import { installMouseDragScroll } from "./utils/dragScroll";
import { readStorage, writeStorage } from "./utils/storage";
import "./theme/index.css";
import "./styles/app.css";
import "./styles/auth-start.css";
import "./styles/profile-settings.css";
import "./styles/design-system.css";
import "./styles/profile/forms.css";
import "./styles/screens/index.css";

const CALLBACK_PATH = "/auth/callback";

async function startMatdagong(): Promise<void> {
  const root = document.getElementById("root");
  if (!root) return;

  try {
    openSharedPath();
    const isCallback = window.location.pathname === CALLBACK_PATH;
    showStartupStatus();
    if (isCallback) await completeSignIn();

    const accessToken = readStoredAccessToken();
    // 처음 온 사람이 공유 링크(맛집 상세 · 맛객 프로필)로 들어오면 로그인 없이 그 화면부터 보여 줍니다(로그인 없이 보기,
    // docs/planned-features.md 2-5). 로그인한 적 있는 기기는 공통 로그인 세션으로 바로 돌아오므로 지금처럼 로그인으로 보냅니다.
    if (!accessToken && !isCallback && !hasSignedInBefore() && isGuestEntryHash(window.location.hash)) {
      renderGuest(root);
      return;
    }
    if (!accessToken) {
      clearStoredAccessToken();
      // 공유받은 /place/<id> 같은 주소로 들어와도(openSharedPath가 #place/<id>로 바꿔 둠) 로그인 뒤 같은 화면을 엽니다.
      rememberReturnHash();
      await beginSignIn();
      return;
    }

    const membership = await getMembership(accessToken);
    if (membership === "reauthenticate") {
      await restartSignIn();
      return;
    }
    await renderMatdagong(root, accessToken, membership);
  } catch {
    clearPendingSignIn();
    showSignInError();
  }
}

/**
 * API 요청 중 토큰이 만료되거나 401을 받으면 http.ts가 한 번만 호출합니다.
 * 화면에 입력 보관을 알리고, 현재 해시 경로를 기억한 뒤 공통 인증을 다시 거칩니다.
 * 인증 서버의 SSO 세션이 살아 있으면 로그인 화면 없이 바로 콜백으로 돌아옵니다.
 */
function restartExpiredSession(): void {
  // 이벤트 처리기는 동기로 실행되므로 페이지를 떠나기 전에 작성 중 입력이 저장됩니다.
  window.dispatchEvent(new Event(SESSION_EXPIRING_EVENT));
  rememberReturnHash();
  beginSignIn().catch(() => {
    showSignInError();
  });
}

/**
 * 화면 파일을 받지 못했을 때(app/screenViews) 한 번 새로 고칩니다. 새 버전을 배포하면 옛 화면 파일 이름이 사라져, 열어 둔 앱이 다음 화면을
 * 받지 못하기 때문입니다. 연결이 끊긴 경우에 새로 고침이 되풀이되지 않도록 1분 안에는 다시 하지 않습니다.
 */
const CHUNK_RELOAD_KEY = "matdagongChunkReloadedAt";
window.addEventListener("vite:preloadError", (event) => {
  const lastReload = Number(readStorage(CHUNK_RELOAD_KEY, "session") ?? 0);
  if (Date.now() - lastReload < 60_000) return;
  event.preventDefault();
  writeStorage(CHUNK_RELOAD_KEY, String(Date.now()), "session");
  window.location.reload();
});

// 첫 화면을 그리기 전에 테마를 정해 기본 색이 잠깐 보였다가 바뀌지 않게 합니다.
applyTheme();
installMouseDragScroll();
setSessionExpiredHandler(restartExpiredSession);

void startMatdagong();
