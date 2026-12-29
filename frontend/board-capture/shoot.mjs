/**
 * 보드용 화면 캡처를 사람 손 없이 찍습니다(개발용 화면 서버 5845가 떠 있어야 함). 설치된 크롬을 헤드리스로 띄워
 * 390×844 · 2배 해상도(780×1688)로 board-capture 페이지를 열고, 화면마다 정해 둔 동작(누르기 등)을 한 뒤 JPG로 저장합니다.
 * 찍은 폴더를 compose-board.ps1 -Shots 에 넘기면 보드가 됩니다(docs/ui/proposals/README.md "보드 다시 만들기").
 *
 *   node frontend/board-capture/shoot.mjs <저장 폴더> [화면 ID ...]
 *
 * 화면 ID를 주면 그 화면만 찍습니다. 기록 단계 2~5 · 저장 실패처럼 사진 · 글 입력이 필요한 화면도 예시 사진 파일을 넣고
 * 글을 채우는 동작(__upload · __fill)으로 자동으로 찍습니다.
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
// 제목 글자로 찾은 칸을 위쪽 바 바로 아래로 올립니다(긴 화면을 부분별로 찍을 때).
window.__scrollToTitle = async (text) => {
  const el = [...document.querySelectorAll("h2, h3")].find((h) => h.textContent.trim().startsWith(text));
  if (!el) throw new Error("찾지 못함: " + text);
  el.style.scrollMarginTop = "72px";
  el.scrollIntoView({ block: "start" });
  await window.__wait(600);
};
// React 입력칸에 글자를 넣습니다(값만 바꾸면 화면이 모르므로 입력 이벤트까지).
window.__type = async (selector, text) => {
  const input = document.querySelector(selector);
  if (!input) throw new Error("찾지 못함: " + selector);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await window.__wait(900);
};
// 선택자에 맞는 요소가 그려질 때까지(최대 6초) 기다립니다(가게 목록처럼 늦게 그려지는 칸).
window.__waitFor = async (selector) => {
  for (let i = 0; i < 30 && !document.querySelector(selector); i++) await window.__wait(200);
  if (!document.querySelector(selector)) throw new Error("찾지 못함: " + selector);
};
// 입력칸 · 글 상자에 글을 넣습니다(placeholder 앞부분이나 선택자로 찾음).
window.__fill = async (target, text) => {
  const el = /^[.#[]/.test(target) ? document.querySelector(target) : [...document.querySelectorAll("input, textarea")].find((field) => field.placeholder.startsWith(target));
  if (!el) throw new Error("찾지 못함: " + target);
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  await window.__wait(300);
};
// 사진 고르기 칸에 board-capture/photos의 예시 사진을 넣습니다(파일 창 대신 같은 파일 목록을 만들어 바뀜 이벤트를 보냄).
window.__upload = async (selector, names) => {
  const input = document.querySelector(selector);
  if (!input) throw new Error("찾지 못함: " + selector);
  const files = new DataTransfer();
  for (const name of names) {
    const blob = await (await fetch("/board-capture/photos/" + name + ".jpg")).blob();
    files.items.add(new File([blob], name + ".jpg", { type: "image/jpeg" }));
  }
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await window.__wait(1500);
};
`;

/**
 * 기록하기 단계를 채우는 동작입니다. 앞에서부터 n개(2~5)를 쓰면 n단계를 채운 화면, 다섯 개 모두 쓰면 최종 확인 화면이 됩니다.
 * 1단계 맨 위 가게와 "오늘 이 가게에 다녀오셨나요?" 확인 → 2단계 사진 세 장 · 대표 메뉴 하나 → 3단계 태그 · 매장 이용 → 4단계 한 줄 · 이야기 · 공개 → 최종 확인.
 */
const RECORD_STEPS = [
  `await __waitFor("[role=radiogroup] [role=radio]");
   document.querySelector("[role=radiogroup] [role=radio]").click(); await __wait(400); await __click("다음"); await __click("다녀왔어요")`,
  `await __waitFor("input[type=file]");
   await __upload("input[type=file]:not([aria-label])", ["bibimbap", "beef-soup", "rolled-omelet"]);
   await __upload('input[type=file][aria-label="메뉴 1 사진"]', ["bibimbap"]);
   await __fill("예: 들기름", "돌솥비빔밥"); await __fill("예: 8", "11000"); window.scrollTo(0, 0)`,
  `await __click("다음");
   for (const tag of ["한식", "면·국수", "담백한", "혼자 가기 좋은", "친절 경험", "예약 권장"]) await __click(tag)`,
  `await __click("다음"); await __fill("예: 반찬", "들기름 향이 고소해서 또 가고 싶은 곳");
   await __fill("메뉴 맛", "면이 쫄깃하고 들기름 향이 진해요. 김가루를 듬뿍 올려 주시고, 혼자 가도 편한 바 자리가 있어요.");
   await __click("공개"); window.scrollTo(0, 0)`,
  `await __click("다음")`,
];

/**
 * 화면 ID → 주소(# 뒤 화면, ? 뒤 상태)와 찍기 전 동작(페이지 안에서 차례로 실행하는 JS).
 * 기록 완료(12-02)는 저장까지 가야 나오는 화면이라 같은 부품(RecordDone)을 예시 기록으로 바로 그립니다.
 */
const SHOTS = {
  "05-01": { hash: "home", steps: [`await __type(".r-search-field input", "연남")`] },
  "05-02": { hash: "home", steps: [`await __click(".r-region-button")`] },
  "05-03": { hash: "home", steps: [`await __click(".r-discover-chips__filter")`] },
  "05-04": {
    hash: "home",
    steps: [`await __click(".r-map-card__guide")`],
  },
  "06-01": { hash: "home" },
  "06-02": { hash: "home", steps: [`await __click(".r-discover-sheet__title .r-text-button")`] },
  "06-03": { hash: "mymap" },
  "06-04": { hash: "mymap", steps: [`await __click(".r-mymap__search")`] },
  "07-01": { hash: "feed" },
  "07-02": { hash: "feed", steps: [`await __click(".r-feed-stories button")`] },
  "07-03": { hash: "notifications" },
  "07-04": { hash: "feed", query: "empty=subscriptions" },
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
  // 맛집 상세: 맛객 둘이 기록한 예시 가게(p2)를 상단 · 추천 이유 · 메뉴와 사진 · 위치로 나눠 찍습니다.
  "09-01": { hash: "place/p2" },
  "09-02": { hash: "place/p2", steps: [`await __scrollToTitle("맛객의 추천 이유")`] },
  "09-03": { hash: "place/p2", steps: [`await __scrollToTitle("대표 메뉴")`] },
  "09-04": { hash: "place/p2", steps: [`await __scrollToTitle("위치")`] },
  // 상세의 주요 동작: 큰 사진 크게 보기(p2) · 가볼 곳에 담은 곳의 하트 풀기(p3) · 내 기록 공개 범위(p1) · 정보 제보(p2)
  "10-01": { hash: "place/p2", steps: [`await __click(".r-place-hero__slide:nth-child(2)")`] },
  // 10-02·10-04는 시안처럼 조건 줄이 보이는 "별로였어요"·설명이 필수인 "기타"를 고른 모습으로 찍습니다.
  "10-02": {
    hash: "place/p3",
    steps: [
      `await __click("[aria-label='하트 풀기']")`,
      `__byText("별로였어요", ".r-option").click(); await __wait(500)`,
    ],
  },
  "10-03": { hash: "place/p1", steps: [`await __click("내 기록 관리")`, `await __click("공개 범위 바꾸기")`] },
  "10-04": {
    hash: "place/p2",
    steps: [
      `await __scrollToTitle("위치")`,
      `await __click("정보 제보")`,
      `__byText("기타", ".r-option").click(); await __wait(500)`,
    ],
  },
  "11-01": { hash: "register" },
  "11-02": { hash: "register", steps: RECORD_STEPS.slice(0, 2) },
  "11-03": { hash: "register", steps: RECORD_STEPS.slice(0, 3) },
  "11-04": { hash: "register", steps: RECORD_STEPS.slice(0, 4) },
  "12-01": { hash: "register", steps: RECORD_STEPS },
  // 저장 실패: 모든 저장이 실패하는 상태(?fail=save)로 끝까지 채우고 저장하기를 누릅니다.
  "18-02": {
    hash: "register",
    query: "fail=save",
    steps: [...RECORD_STEPS, `await __click("저장하기"); await __wait(800)`],
  },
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
         info: { placeId: "p", name: "연남 들기름국수", meta: "한식 · 국수 · 연남동", photo: "/assets/content/intro/ramen-hd.jpg", visibility: "PUBLIC" },
         onMore: () => {},
       }));
       await __wait(800);`,
    ],
  },
  // 내 기록 수정: 내 기록이 있는 가게(p1)의 기록 화면
  "12-03": { hash: "register/p1" },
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
  "16-03": { hash: "profile/t-sora", steps: [`await __click("구독하기")`] },
  "16-04": { hash: "wallet" },
  "17-01": { hash: "settings" },
  "17-02": { hash: "settings", steps: [`await __click("알림 설정")`] },
  "17-03": { hash: "policy/terms" },
  "17-04": { hash: "profile-edit/taste", steps: [`await __click("태그 제안")`] },
  "18-01": { hash: "home", query: "loc=denied" },
  "18-03": { hash: "place/p1", steps: [`await __click("내 기록 관리")`, `await __click("기록 지우기")`] },
  "18-04": { hash: "settings", steps: [`await __click("맛다공 탈퇴")`] },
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
  // 동작이 실패하면 그 순간 화면을 <화면 ID>-error.jpg로 남기고 다음 화면으로 넘어갑니다(어디서 멈췄는지 보려고).
  let failure = null;
  try {
    for (const step of shot.steps ?? []) await evaluate(`(async () => { ${step} })()`);
  } catch (error) {
    failure = error;
  }
  await new Promise((resolve) => setTimeout(resolve, 600));
  const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  writeFileSync(join(outDir, failure ? `${id}-error.jpg` : `${id}.jpg`), Buffer.from(data, "base64"));
  console.log(failure ? `${id}: 실패(${failure.message.split("\n")[0]}), 화면은 ${id}-error.jpg` : `${id}: 찍음`);
}

socket.close();
chrome.kill();
