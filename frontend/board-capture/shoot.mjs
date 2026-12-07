/**
 * 보드용 화면 캡처를 사람 손 없이 찍습니다(개발용 화면 서버 5845가 떠 있어야 함). 설치된 크롬을 헤드리스로 띄워
 * 390×844 · 2배 해상도(780×1688)로 board-capture 페이지를 열고, 화면마다 정해 둔 동작(누르기 등)을 한 뒤 JPG로 저장합니다.
 * 찍은 폴더를 compose-board.ps1 -Shots 에 넘기면 보드가 됩니다(docs/ui/proposals/README.md "보드 다시 만들기").
 *
 *   node frontend/board-capture/shoot.mjs <저장 폴더> [화면 ID ...]
 *
 * 화면 ID를 주면 그 화면만 찍습니다. 아래 SHOTS에 없는 화면(기록 단계 2~4 · 저장 실패처럼 입력이 필요한 화면)은
 * 브라우저에서 직접 찍어 같은 폴더에 같은 이름으로 둡니다.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = "http://localhost:5845/board-capture/";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 9333;

// 페이지 안에서 쓰는 도우미: 글자로 버튼 찾기 · 누르기 · 기다리기
const HELPERS = `
window.__wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
window.__byText = (text, selector = "button, a, [role=button]") =>
  [...document.querySelectorAll(selector)].find((el) => el.textContent.trim().includes(text));
window.__click = async (target) => {
  const el = typeof target === "string" && /^[.#\\[]/.test(target) ? document.querySelector(target) : window.__byText(target);
  if (!el) throw new Error("찾지 못함: " + target);
  el.click();
  await window.__wait(700);
};
// React 입력칸에 글자를 넣습니다(값만 바꾸면 화면이 모르므로 입력 이벤트까지).
window.__type = async (selector, text) => {
  const input = document.querySelector(selector);
  if (!input) throw new Error("찾지 못함: " + selector);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await window.__wait(900);
};
`;

/**
 * 화면 ID → 주소(# 뒤 화면, ? 뒤 상태)와 찍기 전 동작(페이지 안에서 차례로 실행하는 JS).
 * 기록 완료(12-02)는 저장까지 가야 나오는 화면이라 같은 부품(RecordDone)을 예시 기록으로 바로 그립니다.
 */
const SHOTS = {
  "07-03": { hash: "notifications" },
  "07-04": { hash: "feed", query: "empty=1" },
  "08-01": { hash: "tasters" },
  "08-02": { hash: "tasters", steps: [`await __type(".r-tasters input, input[type=search]", "연남")`] },
  "08-03": { hash: "profile/t-minji" },
  // 프로필 하단: 추천 맛집 · 공개 태그 · 활동 지역이 보이게 아래로
  "08-04": {
    hash: "profile/t-minji",
    steps: [
      `window.scrollTo(0, document.body.scrollHeight); document.querySelector(".r-screen")?.scrollTo?.(0, 99999); await __wait(600)`,
    ],
  },
  "11-01": { hash: "register" },
  "12-02": {
    hash: "my",
    steps: [
      `const React = await import("/node_modules/.vite/deps/react.js").then((m) => m.default ?? m);
       const { createRoot } = await import("/node_modules/.vite/deps/react-dom_client.js").then((m) => m.default ?? m);
       const { default: RecordDone } = await import("/src/screens/record/RecordDone.tsx");
       document.getElementById("root").style.display = "none";
       const host = document.createElement("div");
       host.innerHTML = '<div class="app-view"><div class="screen-content"></div></div>';
       document.body.appendChild(host);
       createRoot(host.querySelector(".screen-content")).render(React.createElement(RecordDone, {
         info: { placeId: "p", name: "연남 들기름국수", meta: "한식 · 국수 · 연남동", photo: "/assets/content/intro/ramen.jpg", visibility: "public" },
         onMore: () => {},
       }));
       await __wait(800);`,
    ],
  },
  // 빠른 저장: 내 지도 "기록하기" → "빠른 저장", 맨 위 가게를 고른 모양
  "12-04": {
    hash: "mymap",
    steps: [`await __click(".r-record-fab")`, `await __click("빠른 저장")`, `await __click(".r-record-result")`],
  },
  "13-01": { hash: "my" },
  "13-02": { hash: "saved/wish" },
  "13-03": { hash: "drafts" },
  "13-04": { hash: "saved/record" },
  "14-01": { hash: "diary" },
  "14-02": { hash: "recent" },
  "14-03": { hash: "drafts", steps: [`await __click(".r-swipe-row__action")`] },
  "14-04": { hash: "disliked" },
  "15-01": { hash: "profile-edit" },
  "15-02": { hash: "profile-edit/cover" },
  "15-03": { hash: "profile-edit/taste" },
  "15-04": { hash: "profile-edit/avoid" },
  "16-01": { hash: "subscriptions" },
  "16-02": { hash: "subscriptions/incoming" },
  "16-04": { hash: "wallet" },
  "17-01": { hash: "settings" },
  "17-02": { hash: "settings", steps: [`await __click("알림 설정")`] },
  "18-01": { hash: "home", query: "loc=denied" },
};

const outDir = process.argv[2];
if (!outDir) {
  console.error("사용법: node frontend/board-capture/shoot.mjs <저장 폴더> [화면 ID ...]");
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
const wanted = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(SHOTS);

const profile = mkdtempSync(join(tmpdir(), "board-shoot-"));
const chrome = spawn(CHROME, [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  "about:blank",
]);

async function pageSocket() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((target) => target.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // 크롬이 아직 뜨는 중
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("크롬 디버깅 연결 실패");
}

const socket = new WebSocket(await pageSocket());
await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
let nextId = 0;
const pending = new Map();
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, (message) => (message.error ? reject(new Error(message.error.message)) : resolve(message.result)));
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "실행 오류");
  return result.result.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

let round = 0;
for (const id of wanted) {
  const shot = SHOTS[id];
  if (!shot) {
    console.log(`${id}: 자동 캡처 목록에 없음(브라우저에서 직접 찍기)`);
    continue;
  }
  // ?r= 은 매번 새 페이지로 읽게 하는 값(같은 주소면 # 만 바뀌어 앱 상태가 남음)
  const query = [`r=${Date.now()}-${round++}`, shot.query].filter(Boolean).join("&");
  await send("Page.navigate", { url: `${BASE}?${query}#${shot.hash}` });
  await new Promise((resolve) => setTimeout(resolve, 3500)); // 예시 데이터 · 지도 · 사진이 그려질 때까지
  await evaluate(`(async () => { ${HELPERS} })()`);
  for (const step of shot.steps ?? []) await evaluate(`(async () => { ${step} })()`);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  writeFileSync(join(outDir, `${id}.jpg`), Buffer.from(data, "base64"));
  console.log(`${id}: 찍음`);
}

socket.close();
chrome.kill();
