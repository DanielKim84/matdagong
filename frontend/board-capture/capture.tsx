/**
 * 화면 보드(docs/ui/proposals/boards) 캡처 전용 진입점입니다. 개발 서버에서 http://localhost:5845/board-capture/#<화면> 으로 엽니다.
 * 실제 앱(App)을 그대로 그리고, 서버 요청(fetch)·현재 위치만 아래 문서용 예시 데이터로 바꿉니다. 로그인·서버·DB는 쓰지 않습니다.
 * 배포 빌드에는 들어가지 않습니다(vite build 입력은 frontend/index.html 하나).
 *
 * 앱 시작 화면은 #start(접속 중, 보드 02-01) · #login-error(로그인 오류, 02-03), 가입 전 화면은 #intro(서비스 소개) · #signup(가입 1~3단계)으로 엽니다.
 * 주소 뒤 검색어로 상태를 바꿉니다: ?loc=denied(위치 권한 거부), ?fail=save(사용자가 누르는 모든 저장 실패), ?empty=1(목록이 모두 빈 계정), ?empty=subscriptions(구독한 맛객만 없는 계정),
 * ?many=1(알림 45개 · 나를 구독한 사람 26명: 서버가 20개씩 나눠 주는 목록의 이어 받기 확인용, 연남 작은 식탁(p1)을 기록한 맛객 26명:
 * 맛집 상세 "맛객 N명 모두 보기"·이름 찾기와 20명이 넘는 맛객의 메뉴·태그를 고를 때 받는 것 확인용).
 * 보드용 캡처는 shoot.mjs가 이 페이지를 헤드리스 크롬으로 열어 자동으로 찍습니다.
 * 예시 데이터의 모양은 services/*.ts 응답 형식과 맞춥니다. 응답 형식이 바뀌면 여기도 함께 고칩니다.
 */
import { createRoot } from "react-dom/client";
import App from "../src/app/App";
import GuestApp from "../src/app/GuestApp";
import IntroScreen from "../src/screens/onboarding/IntroScreen";
import SignupScreen from "../src/screens/onboarding/SignupScreen";
import { showSignInError, showStartupStatus } from "../src/app/startupView";
import { STORAGE_KEYS, writeStorage } from "../src/utils/storage";
import { applyTheme } from "../src/theme/applyTheme";
import "../src/theme/index.css";
import "../src/styles/app.css";
import "../src/styles/auth-start.css";
import "../src/styles/profile-settings.css";
import "../src/styles/design-system.css";
import "../src/styles/profile/forms.css";
import "../src/styles/screens/index.css";

const params = new URLSearchParams(window.location.search);
const ME = "acc-me";
const NOW = Date.now();
const DAY = 86_400_000;
const ago = (days: number, hours = 0) => new Date(NOW - days * DAY - hours * 3_600_000).toISOString();
const photo = (name: string) => `/assets/content/intro/${name}.jpg`;
// 캡처에만 쓰는 예시 사진(board-capture/photos, 생성 이미지라 실제 인물·가게가 아님): 사람 사진·이름에 맞는 메뉴 사진입니다.
const shot = (name: string) => `/board-capture/photos/${name}.jpg`;
// 맛객 사진은 서버 주소·http 주소만 그리므로(utils/profileMedia avatarSource) 전체 주소로 줍니다.
// 연남동 동진시장 근처. 아래 가게 좌표와 현재 위치를 같은 동네에 둡니다.
const HERE = { latitude: 37.5609, longitude: 126.9246 };

const TASTERS = [
  {
    tasterId: "t-minji",
    tasterName: "맛객 민지",
    avatar: location.origin + photo("taster-minji"),
    avatarVariant: 1,
    // 첫 배경은 앱 기본 배경 5번(한옥 골목, 밝고 큰 그림) — 08-01 추천 카드 · 08-03 프로필 위가 이 그림입니다(2026-12-10 사진 교체)
    profileCoverUrls: ["default-cover:5", photo("ramen-hd")],
    activityScope: "LOCAL",
    activityRegions: ["연남동", "망원동"],
    intro: "연남·망원 골목에서 혼밥하기 좋은 곳을 기록해요.",
    subscriberCount: 128,
    profileTags: ["혼자 가기 좋은", "면·국수", "가성비 좋은"],
    matchScore: 86,
    trustScore: 78,
    trustLevel: "TRUSTED",
  },
  {
    tasterId: "t-jun",
    tasterName: "골목탐험가 준",
    avatar: location.origin + shot("taster-man"),
    avatarVariant: 2,
    profileCoverUrls: [shot("restaurant-interior"), shot("doenjang-stew")],
    activityScope: "BOTH",
    activityRegions: ["연남동", "서교동"],
    // 소개가 두 줄을 넘는 예시(맛객 프로필 이름 아래 … · 더 보기)
    intro:
      "노포와 국물 요리를 좋아해요. 서교동 골목 백반집부터 망원 시장 칼국수까지, 오래된 가게를 찾아다니며 메뉴와 가격을 꼼꼼히 남겨요.",
    subscriberCount: 64,
    profileTags: ["노포", "국물이 진한", "술 한잔"],
    matchScore: 74,
    trustScore: 61,
    trustLevel: "NORMAL",
  },
  {
    tasterId: "t-sora",
    tasterName: "디저트 소라",
    avatar: location.origin + shot("strawberry-cake"),
    avatarVariant: 3,
    profileCoverUrls: [photo("nearby-cafe"), shot("strawberry-cake")],
    activityScope: "LOCAL",
    activityRegions: ["연희동"],
    intro: "빵과 케이크가 맛있는 카페만 골라요.",
    subscriberCount: 212,
    profileTags: ["빵 맛집", "디저트·케이크", "감성 인테리어"],
    matchScore: 69,
    trustScore: null,
    trustLevel: null,
  },
  {
    tasterId: "t-ho",
    tasterName: "국밥원정대",
    avatar: location.origin + shot("beef-soup"),
    avatarVariant: 4,
    profileCoverUrls: [shot("beef-soup"), photo("stew-hd")],
    activityScope: "TRAVEL",
    activityRegions: ["마포구"],
    intro: null,
    subscriberCount: 37,
    profileTags: ["국밥·찌개", "해장", "현지인 단골집"],
    matchScore: 58,
    // 입맛이 다른 편(함께 다녀온 곳이 5곳 이상인데 거의 다 엇갈림) 예시: 칩은 회색 "입맛 다름"
    trustScore: 6,
    trustLevel: "DIFFERENT",
  },
];

type Rec = {
  tasterId: string;
  tasterName: string;
  note: string;
  // checkedAt은 서버 MenuView.checkedAt(맛객이 이름·가격을 적은 시각)입니다. 예시는 기록을 남긴 날과 같게 둡니다.
  menus: { name: string; price: number; photo: string; checkedAt?: string }[];
  photos: string[];
  tags: string[];
  tagGroups: Record<string, string>;
  visitConditions: string[];
  visibility: "PUBLIC" | "PRIVATE";
  recordedAt: string;
  editedAt: string | null;
};
const rec = (
  tasterId: string,
  note: string,
  menus: Rec["menus"],
  photos: string[],
  tags: [string, string][],
  visitConditions: string[],
  days: number,
  visibility: Rec["visibility"] = "PUBLIC",
): Rec => ({
  tasterId,
  tasterName: tasterId === ME ? NICKNAME : (TASTERS.find((t) => t.tasterId === tasterId)?.tasterName ?? ""),
  note,
  menus: menus.map((menu) => ({ ...menu, checkedAt: ago(days) })),
  photos,
  tags: tags.map(([name]) => name),
  tagGroups: Object.fromEntries(tags),
  visitConditions,
  visibility,
  recordedAt: ago(days),
  editedAt: null,
});
const NICKNAME = "오늘의한끼";

const place = (
  id: string,
  name: string,
  category: string,
  address: string,
  offset: [number, number],
  tasters: Rec[],
) => ({
  id,
  providerCode: "KAKAO",
  providerPlaceId: id.replace("p", "9000"),
  roadAddress: `서울 마포구 ${address}`,
  lotAddress: `서울 마포구 ${address}`,
  providerPhone: "02-333-0000",
  providerUrl: null,
  name,
  category,
  address: `서울 마포구 ${address}`,
  latitude: HERE.latitude + offset[0],
  longitude: HERE.longitude + offset[1],
  recordCount: tasters.length,
  visitConditions: [...new Set(tasters.flatMap((t) => t.visitConditions))],
  tasters,
});

const PLACES = [
  place(
    "p1",
    "연남 작은 식탁",
    "음식점 > 한식 > 한정식",
    "연남동 239-5",
    [0.0012, 0.0008],
    [
      rec(
        ME,
        "반찬까지 정갈해서 또 가고 싶은 곳\n계절 반찬이 매번 달라서 갈 때마다 새로워요.",
        [
          { name: "제철 백반", price: 11000, photo: photo("stew-hd") },
          { name: "계란말이", price: 7000, photo: shot("rolled-omelet") },
        ],
        [photo("stew-hd"), photo("table"), shot("rolled-omelet")],
        [
          ["한식", "CUISINE"],
          ["담백한", "TASTE"],
          ["혼자 가기 좋은", "OCCASION"],
        ],
        ["예약 권장", "아이 의자 있음"],
        0,
      ),
      rec(
        "t-minji",
        "혼밥하기 편한 바 자리가 있어요",
        [{ name: "제철 백반", price: 11000, photo: shot("doenjang-stew") }],
        [shot("doenjang-stew")],
        [
          ["한식", "CUISINE"],
          ["가성비 좋은", "TASTE"],
        ],
        ["웨이팅 있는 곳"],
        9,
      ),
    ],
  ),
  place(
    "p2",
    "연남 들기름국수",
    "음식점 > 한식 > 국수",
    "연남동 227-12",
    [-0.0006, 0.0015],
    [
      rec(
        "t-minji",
        "고소한 들기름 향이 진해요",
        [
          { name: "들기름막국수", price: 9500, photo: photo("cold-noodles") },
          { name: "수육", price: 15000, photo: photo("place-yukmi") },
        ],
        // 두 번째 사진은 가게 안(세로로 자른 큰 그림) — 09-03 맛집 사진 · 10-01 사진 크게 보기가 이 사진입니다(2026-12-10 사진 교체)
        [photo("cold-noodles"), shot("restaurant-interior-tall")],
        [
          ["면·국수", "CUISINE"],
          ["담백한", "TASTE"],
        ],
        ["브레이크타임 있음"],
        1,
      ),
      rec(
        "t-jun",
        "면이 탱탱하고 양이 넉넉해요",
        [{ name: "들기름막국수", price: 9500, photo: photo("cold-noodles") }],
        [shot("restaurant-interior-tall")],
        [
          ["면·국수", "CUISINE"],
          ["양이 넉넉한", "TASTE"],
        ],
        [],
        // 대표 메뉴 "6개월 전 기록"과 "6개월이 지난 메뉴" 안내 예시: p2에서 › 로 준을 고르면 보입니다(보드 09는 구독한 민지가 먼저라 "어제 기록").
        200,
      ),
    ],
  ),
  place(
    "p3",
    "연희 빵공방",
    "음식점 > 카페 > 제과,베이커리",
    "연남동 260-7",
    [0.0021, -0.0011],
    [
      rec(
        "t-sora",
        "소금빵이 겉바속촉이에요",
        [{ name: "소금빵", price: 3800, photo: photo("nearby-cafe") }],
        [photo("nearby-cafe")],
        [
          ["빵 맛집", "CAFE"],
          ["감성 인테리어", "MOOD"],
        ],
        ["포장 가능"],
        3,
      ),
    ],
  ),
  place(
    "p4",
    "동진 숯불구이",
    "음식점 > 한식 > 육류,고기",
    "연남동 245-1",
    [-0.0014, -0.0009],
    [
      rec(
        "t-ho",
        "숯불 향이 제대로예요",
        [{ name: "숯불 돼지갈비", price: 17000, photo: shot("grilled-pork") }],
        [shot("grilled-pork")],
        [
          ["고기·구이", "CUISINE"],
          ["불향", "TASTE"],
          ["친구 모임", "OCCASION"],
        ],
        ["단체석·룸", "주차 어려움"],
        5,
      ),
      rec(
        ME,
        "고기 굽는 걸 직접 해 줘서 편했어요",
        [{ name: "숯불 돼지갈비", price: 17000, photo: shot("grilled-pork") }],
        [photo("place-yukmi")],
        [
          ["고기·구이", "CUISINE"],
          ["친구 모임", "OCCASION"],
        ],
        ["단체석·룸"],
        6,
        "PRIVATE",
      ),
    ],
  ),
  place(
    "p5",
    "동교 라멘집",
    "음식점 > 일식 > 라멘",
    "동교동 148-3",
    [0.0004, 0.0024],
    [
      rec(
        "t-jun",
        "돈코츠 국물이 진하고 차슈가 두툼해요",
        [{ name: "돈코츠 라멘", price: 10000, photo: photo("ramen-hd") }],
        [photo("ramen-hd"), photo("visit-2")],
        [
          ["일식", "CUISINE"],
          ["국물이 진한", "TASTE"],
        ],
        ["웨이팅 있는 곳", "늦게까지 영업"],
        4,
      ),
    ],
  ),
  place(
    "p6",
    "카페 오후",
    "음식점 > 카페",
    "연남동 383-21",
    [-0.0019, 0.0004],
    [
      rec(
        ME,
        "창가 자리에서 작업하기 좋았어요",
        [{ name: "딸기 생크림 케이크", price: 7500, photo: shot("strawberry-cake") }],
        [photo("room"), shot("strawberry-cake")],
        [
          ["디저트·케이크", "CAFE"],
          ["작업하기 좋은", "CAFE"],
        ],
        ["테라스·야외석"],
        14,
      ),
      rec(
        "t-sora",
        "케이크가 너무 달지 않아요",
        [{ name: "딸기 생크림 케이크", price: 7500, photo: shot("strawberry-cake") }],
        [shot("strawberry-cake")],
        [["디저트·케이크", "CAFE"]],
        [],
        20,
      ),
    ],
  ),
  place(
    "p7",
    "연남 닭갈비",
    "음식점 > 한식 > 닭요리",
    "연남동 504-9",
    [0.0009, -0.0021],
    [
      rec(
        "t-ho",
        "철판 볶음밥까지 꼭 드세요",
        [{ name: "철판 닭갈비", price: 13000, photo: photo("nearby-dakgalbi") }],
        [photo("nearby-dakgalbi")],
        [
          ["매콤·얼큰", "TASTE"],
          ["친구 모임", "OCCASION"],
        ],
        [],
        8,
      ),
    ],
  ),
  place(
    "p8",
    "서교 파스타",
    "음식점 > 양식 > 이탈리안",
    "서교동 395-17",
    [-0.0024, -0.0018],
    [
      rec(
        "t-minji",
        "토마토 파스타 소스가 진해요",
        [{ name: "토마토 파스타", price: 16000, photo: shot("tomato-pasta") }],
        [shot("tomato-pasta")],
        [
          ["양식", "CUISINE"],
          ["데이트·기념일", "OCCASION"],
        ],
        ["예약 권장"],
        2,
      ),
    ].map((record) => ({ ...record, editedAt: ago(1) })),
  ),
  place(
    "p9",
    "연남 마라탕",
    "음식점 > 중식",
    "연남동 568-2",
    [0.0027, 0.0012],
    [
      rec(
        "t-jun",
        "얼얼한 맛을 단계별로 고를 수 있어요",
        [{ name: "마라탕", price: 11000, photo: photo("stew-hd") }],
        [photo("stew-hd")],
        [
          ["중식", "CUISINE"],
          ["매콤·얼큰", "TASTE"],
        ],
        [],
        11,
      ),
    ],
  ),
  place(
    "p10",
    "동교 돈가스",
    "음식점 > 일식 > 돈까스,우동",
    "동교동 200-8",
    [-0.0005, -0.0027],
    [
      rec(
        "t-ho",
        "두툼한 등심이 바삭해요",
        [{ name: "등심 돈가스", price: 12000, photo: photo("table") }],
        [photo("table")],
        [
          ["일식", "CUISINE"],
          ["양이 넉넉한", "TASTE"],
        ],
        [],
        15,
      ),
    ],
  ),
  place(
    "p11",
    "망원 칼국수",
    "음식점 > 한식 > 국수",
    "망원동 412-3",
    [0.003, -0.004],
    [
      rec(
        "t-minji",
        "바지락이 아낌없이 들어가요",
        [{ name: "바지락 칼국수", price: 9000, photo: shot("beef-soup") }],
        [shot("beef-soup")],
        [
          ["면·국수", "CUISINE"],
          ["국물이 진한", "TASTE"],
        ],
        [],
        7,
      ),
    ],
  ),
  place(
    "p12",
    "연남 쌀국수",
    "음식점 > 아시아음식 > 베트남음식",
    "연남동 228-4",
    [0.001, 0.002],
    [
      rec(
        "t-jun",
        "양지 쌀국수 국물이 깔끔해요",
        [{ name: "양지 쌀국수", price: 11000, photo: shot("doenjang-stew") }],
        [shot("doenjang-stew")],
        [
          ["아시안", "CUISINE"],
          ["국물이 진한", "TASTE"],
        ],
        [],
        10,
      ),
    ],
  ),
];

const mine = () => PLACES.filter((p) => p.tasters.some((t) => t.tasterId === ME));
const marks = (pairs: [string, number][]) => pairs.map(([placeId, days]) => ({ placeId, markedAt: ago(days) }));

// 빠른 저장한 곳입니다. 실제 서버처럼 빠른 저장은 다녀온 곳(visits)에도 함께 남고 맛다공 장소(placeId)를 만듭니다.
const DRAFTS = [
  ["p11", 0, 2],
  ["p12", 3, 0],
].map(([id, days, hours]) => {
  const p = PLACES.find((item) => item.id === id)!;
  return {
    providerCode: "KAKAO",
    providerPlaceId: p.providerPlaceId,
    placeName: p.name,
    category: p.category,
    address: p.address,
    latitude: p.latitude,
    longitude: p.longitude,
    providerPhone: null,
    providerUrl: null,
    roadAddress: p.roadAddress,
    lotAddress: p.lotAddress,
    savedAt: ago(days as number, hours as number),
    placeId: p.id,
  };
});

// V49 태그 사전과 V52 매장 이용 역할(커뮤니티 DB taste_tags)을 그대로 옮겼습니다.
const TAG_GROUPS: [string, string[]][] = [
  [
    "CUISINE",
    [
      "한식",
      "고기·구이",
      "국밥·찌개",
      "면·국수",
      "해산물·회",
      "일식",
      "중식",
      "양식",
      "분식",
      "치킨·피자·버거",
      "아시안",
      "술집",
      "비건·채식",
    ],
  ],
  ["TASTE", ["매콤·얼큰", "순한 맛", "담백한", "국물이 진한", "달콤한", "불향", "양이 넉넉한", "가성비 좋은"]],
  [
    "CAFE",
    [
      "커피 맛집",
      "빵 맛집",
      "디저트·케이크",
      "브런치",
      "대형 카페",
      "한옥·전통찻집",
      "작업하기 좋은",
      "빙수·아이스크림",
      "떡·전통 디저트",
      "시그니처 음료",
    ],
  ],
  [
    "TRAVEL",
    [
      "드라이브 코스",
      "가는 길에 들르기 좋은",
      "여행지 대표 맛집",
      "현지인 단골집",
      "시장 맛집",
      "휴게소·국도변",
      "산책·나들이 코스",
    ],
  ],
  [
    "MOOD",
    [
      "오션뷰",
      "자연 뷰",
      "야경·노을",
      "루프탑·테라스",
      "통창·탁 트인",
      "감성 인테리어",
      "노포",
      "조용한",
      "고급스러운",
    ],
  ],
  [
    "OCCASION",
    ["혼자 가기 좋은", "데이트·기념일", "가족 외식", "아이와 함께", "친구 모임", "단체·회식", "술 한잔", "해장"],
  ],
  [
    "VISIT",
    [
      "주차 편리",
      "주차 어려움",
      "예약 권장",
      "웨이팅 있는 곳",
      "브레이크타임 있음",
      "늦게까지 영업",
      "반려동물 동반",
      "노키즈존",
      "아이 의자 있음",
      "단체석·룸",
      "테라스·야외석",
      "포장 가능",
      "친절 경험",
      "불친절 경험",
    ],
  ],
];
const AVOID = ["주차 어려움", "웨이팅 있는 곳", "브레이크타임 있음", "노키즈존", "불친절 경험"];
const BOTH = ["예약 권장", "반려동물 동반"];
/** 하나만 고르기 짝(커뮤니티 V1_4 taste_tags.pick_one_key와 같은 처음 값) */
const PICK_ONE: Record<string, string> = {
  "주차 편리": "PARKING",
  "주차 어려움": "PARKING",
  "친절 경험": "SERVICE",
  "불친절 경험": "SERVICE",
};
const TAGS = TAG_GROUPS.flatMap(([tagGroup, names]) =>
  names.map((name) => ({
    name,
    tagGroup,
    visitRole: tagGroup !== "VISIT" ? null : AVOID.includes(name) ? "AVOID" : BOTH.includes(name) ? "BOTH" : "SEEK",
    pickOneKey: PICK_ONE[name] ?? null,
    hidden: false,
  })),
);

const PROFILE = {
  accountId: ME,
  nickname: NICKNAME,
  profileImgUrl: location.origin + shot("taster-woman"),
  avatarVariant: 5,
  profileCoverUrls: [photo("table"), shot("rolled-omelet"), shot("grilled-beef")],
  activityScope: "LOCAL",
  activityRegions: ["연남동", "망원동"],
  intro: "퇴근길에 들르기 좋은 동네 밥집을 기록해요.",
  profileTags: ["한식", "담백한", "혼자 가기 좋은", "디저트·케이크"],
  excludedTags: ["노키즈존"],
  hiddenByReports: params.has("hidden"),
};

/**
 * ?hidden=open|pending|rejected면 내 프로필이 신고로 가려진 상태(나 탭 안내 · 이의 신청)를 그립니다(커뮤니티 TasterAppealService).
 * open은 이의 신청 전, pending은 확인 중, rejected는 받아들이지 않은 뒤 15일이 지나기 전입니다.
 */
const HIDDEN_STATE = params.get("hidden");
const MODERATION = {
  hidden: true,
  hiddenAt: new Date(NOW - 6 * DAY).toISOString(),
  reports: [
    { reason: "ADVERTISING", count: 4 },
    { reason: "OTHER", count: 1 },
  ],
  appeal:
    HIDDEN_STATE === "pending"
      ? { status: "PENDING", requestedAt: new Date(NOW - 3 * 3600_000).toISOString(), reply: null, handledAt: null }
      : HIDDEN_STATE === "rejected"
        ? {
            status: "REJECTED",
            requestedAt: new Date(NOW - 3 * DAY).toISOString(),
            reply:
              "기록마다 같은 가게 할인 안내가 있어 광고 신고를 그대로 두었어요. 홍보 문구를 지우고 15일 뒤 다시 신청해 주세요.",
            handledAt: new Date(NOW - 2 * DAY).toISOString(),
          }
        : null,
  canAppeal: HIDDEN_STATE === "open",
  nextAppealAt: HIDDEN_STATE === "rejected" ? new Date(NOW + 13 * DAY).toISOString() : null,
};

const SUBSCRIPTIONS = [
  {
    subscriptionId: "s1",
    targetAccountId: "t-minji",
    targetNickname: "맛객 민지",
    subscriptionType: "FREE",
    termMonths: null,
    startAt: ago(40),
    endAt: null,
    autoRenew: false,
    freeAfterEnd: false,
    priceAmount: 0,
  },
  {
    subscriptionId: "s2",
    targetAccountId: "t-jun",
    targetNickname: "골목탐험가 준",
    subscriptionType: "PAID",
    termMonths: 1,
    startAt: ago(10),
    endAt: new Date(NOW + 20 * DAY).toISOString(),
    autoRenew: true,
    freeAfterEnd: false,
    priceAmount: 0,
  },
];

const INCOMING = [
  {
    subscriptionId: "i1",
    subscriberAccountId: "u1",
    subscriberNickname: "망원동주민",
    avatar: location.origin + shot("grilled-pork"),
    avatarVariant: 2,
    subscriptionType: "FREE",
    subscribedAt: ago(12, 0),
    autoRenew: true,
  },
  {
    subscriptionId: "i2",
    subscriberAccountId: "u2",
    subscriberNickname: "점심탐험",
    avatar: location.origin + shot("bibimbap"),
    avatarVariant: 6,
    subscriptionType: "FREE",
    subscribedAt: ago(1, 1),
    autoRenew: true,
  },
  {
    subscriptionId: "i3",
    subscriberAccountId: "t-minji",
    subscriberNickname: "맛객 민지",
    avatar: location.origin + photo("taster-minji"),
    avatarVariant: 1,
    subscriptionType: "PAID",
    subscribedAt: ago(40, 0),
    autoRenew: true,
  },
];

const BASE_NOTIFICATIONS = {
  items: [
    {
      notificationType: "TASTER_NEW_PLACE",
      notificationId: "n1",
      title: "맛객 민지님이 새 맛집을 기록했어요",
      message: "연남 들기름국수 · 고소한 들기름 향이 진해요",
      targetType: "PLACE",
      targetId: "p2",
      createdAt: ago(0, 3),
      readAt: null,
    },
    {
      notificationType: "NEW_SUBSCRIBER",
      notificationId: "n2",
      title: "점심탐험님이 나를 구독했어요",
      message: "내 공개 기록을 피드에서 보게 돼요",
      targetType: "MY_SUBSCRIBERS",
      targetId: null,
      createdAt: ago(1, 1),
      readAt: null,
    },
    {
      notificationType: "SYSTEM_NOTICE",
      notificationId: "n3",
      title: "맛다공 소식",
      message: "기록할 곳에서 다녀온 가게를 바로 기록할 수 있어요",
      targetType: null,
      targetId: null,
      createdAt: ago(9),
      readAt: ago(8),
    },
  ],
};

/** 서버 ListSlice처럼 한 번에 이만큼씩 나눠 줍니다(common ListSlice.APP_PAGE_SIZE). */
const PAGE_SIZE = 20;

/** 서버처럼 cursor(여기서는 앞에서 몇 번째부터인지) 뒤 한 묶음과 다음 위치를 줍니다. */
function slicePage<T>(items: T[], query: URLSearchParams) {
  const from = Number(query.get("cursor") ?? 0);
  const next = from + PAGE_SIZE;
  return { items: items.slice(from, next), nextCursor: next < items.length ? String(next) : null };
}

// ?many=1: 이어 받기를 확인하도록 알림 45개(오늘 · 지난 1주 · 지난 알림)와 나를 구독한 사람 26명(유료 7명)을 만듭니다.
const isMany = params.get("many") === "1";

const CROWD_NAMES = [
  "을지로 노포 탐험대",
  "강릉 바다 산책",
  "망원동 국밥러",
  "디저트 수집가",
  "주말엔 드라이브",
  "강남 혼밥 직장인",
  "성수 빵지순례",
  "한옥 카페 노마드",
  "아이랑 주말 나들이",
  "합정 술집 지도",
  "연희동 브런치",
  "마포 칼국수 일기",
  "서촌 골목 산책",
  "동네 백반 탐험",
  "비 오는 날 국물",
  "퇴근길 한 그릇",
  "첫 끼는 든든하게",
  "혼술 바 리스트",
  "골목 분식 기록",
  "아침 빵 순례",
  "주말 시장 투어",
  "평양냉면 순례자",
  "제철 반찬 일기",
  "한 그릇 기록장",
];
if (isMany) {
  // 앞 기록(내 기록·민지)보다 오래된 기록들이라 서버처럼 오래된 것부터 메뉴·태그가 빠집니다(crowdDetail).
  CROWD_NAMES.forEach((name, index) =>
    PLACES[0].tasters.push({
      ...rec(
        `t-crowd-${index}`,
        "점심 백반이 든든해요\n반찬이 정갈하고 밥이 맛있어요.",
        [{ name: "제철 백반", price: 11000, photo: shot("doenjang-stew") }],
        [shot("doenjang-stew")],
        [
          ["한식", "CUISINE"],
          ["담백한", "TASTE"],
        ],
        [],
        10 + index,
      ),
      tasterName: name,
    }),
  );
  PLACES[0].recordCount = PLACES[0].tasters.length;
}

/**
 * 서버 PlaceViewLoader.loadDetail처럼 맛집 상세는 모든 기록을 담되, 내 기록 먼저·최근 기록 20개(DETAIL_FULL_RECORDS)만 다 담고
 * 나머지는 메뉴·태그를 빼고(partial) 보냅니다. 화면이 그 맛객을 고르면 /places/{id}/records/{tasterId}로 다시 받습니다.
 */
function crowdDetail(p: (typeof PLACES)[number]) {
  const fullIds = new Set(
    [...p.tasters]
      .sort(
        (left, right) =>
          Number(right.tasterId === ME) - Number(left.tasterId === ME) ||
          Date.parse(right.recordedAt) - Date.parse(left.recordedAt),
      )
      .slice(0, 20)
      .map((taster) => taster.tasterId),
  );
  return {
    ...p,
    tasters: p.tasters.map((taster) =>
      fullIds.has(taster.tasterId)
        ? { ...taster, partial: false }
        : { ...taster, menus: [], tags: [], tagGroups: {}, partial: true },
    ),
  };
}

/** 맛집 상세에서 메뉴·태그를 빼고 받은 맛객 한 명의 전체 기록입니다(PlaceController.getRecord). 공개 보기면 공개 기록만 줍니다. */
function placeRecord(api: string, onlyPublic: boolean) {
  const match = api.match(/^\/places\/(p\d+)\/records\/(.+)$/);
  if (!match) return undefined;
  const record = PLACES.find((p) => p.id === match[1])?.tasters.find(
    (taster) => taster.tasterId === decodeURIComponent(match[2]) && (!onlyPublic || taster.visibility === "PUBLIC"),
  );
  if (!record) throw new Response(JSON.stringify({ detail: "기록을 찾을 수 없어요." }), { status: 404 });
  return { ...record, partial: false };
}
type MockNotification = Omit<(typeof BASE_NOTIFICATIONS.items)[number], "targetType" | "targetId" | "readAt"> & {
  targetType: string | null;
  targetId: string | null;
  readAt: string | null;
};
const NOTIFICATION_ITEMS: MockNotification[] = isMany
  ? Array.from({ length: 45 }, (_, index) => ({
      notificationType: "SYSTEM_NOTICE",
      notificationId: `many-${index}`,
      title: `맛다공 소식 ${index + 1}`,
      message: "기록할 곳에서 다녀온 가게를 바로 기록할 수 있어요",
      targetType: null,
      targetId: null,
      createdAt: index < 25 ? ago(0, index / 10) : index < 35 ? ago(index - 23) : ago(20 + index),
      readAt: index % 3 === 0 ? ago(0) : null,
    }))
  : BASE_NOTIFICATIONS.items;
/** 기기 시간대 날짜("2026-12-18")입니다. 서버가 요청한 시간대로 날마다 수를 세는 것과 같게 셉니다. */
const localDay = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
/** 알림함 응답(서버 NotificationService.list): 한 묶음과 전체 기준 수입니다. */
function notificationFeed(items: typeof NOTIFICATION_ITEMS, query: URLSearchParams) {
  const days = new Map<string, number>();
  items.forEach((item) => days.set(localDay(item.createdAt), (days.get(localDay(item.createdAt)) ?? 0) + 1));
  return {
    ...slicePage(items, query),
    unreadCount: items.filter((item) => !item.readAt).length,
    totalCount: items.length,
    dayCounts: [...days].map(([day, count]) => ({ day, count })),
  };
}

const INCOMING_ITEMS: (typeof INCOMING)[number][] = isMany
  ? [
      ...INCOMING,
      ...Array.from({ length: 23 }, (_, index) => ({
        subscriptionId: `many-${index}`,
        subscriberAccountId: `u-many-${index}`,
        subscriberNickname: `구독자${index + 1}`,
        avatar: location.origin + shot("bibimbap"),
        avatarVariant: (index % 6) + 1,
        subscriptionType: index < 6 ? "PAID" : "FREE",
        subscribedAt: ago(index + 2, 0),
        autoRenew: true,
      })),
    ]
  : INCOMING;
/** 나를 구독한 사람 응답(서버 SubscriptionService.subscribers): 유료 먼저 · 최근 구독 순서로 한 묶음과 전체 유료 · 무료 수입니다. */
function incomingPage(items: typeof INCOMING_ITEMS, query: URLSearchParams) {
  const sorted = [...items].sort(
    (left, right) =>
      Number(right.subscriptionType === "PAID") - Number(left.subscriptionType === "PAID") ||
      right.subscribedAt.localeCompare(left.subscribedAt),
  );
  const paidCount = items.filter((item) => item.subscriptionType === "PAID").length;
  return { ...slicePage(sorted, query), paidCount, freeCount: items.length - paidCount };
}

const TAG_REQUESTS = [
  {
    requestType: "TAG",
    requestId: "r1",
    tagName: "평양냉면",
    tagGroup: "CUISINE",
    status: "PENDING",
    reason: "냉면집을 따로 찾고 싶어요",
    reviewNote: null,
    requestedAt: ago(1),
    reviewedAt: null,
  },
  {
    requestType: "TAG",
    requestId: "r2",
    tagName: "브런치",
    tagGroup: "CAFE",
    status: "APPROVED",
    reason: null,
    reviewNote: "추가했어요",
    requestedAt: ago(12),
    reviewedAt: ago(10),
  },
  {
    requestType: "TAG",
    requestId: "r3",
    tagName: "맛있는 곳",
    tagGroup: "TASTE",
    status: "REJECTED",
    reason: null,
    reviewNote: "다른 태그와 뜻이 겹쳐요",
    requestedAt: ago(20),
    reviewedAt: ago(18),
  },
];

/** 다른 맛객의 공개 기록을 최신순으로 펼칩니다(서버 PlaceBrowseService.feed·stories와 같은 순서). */
function publicRecords(tasterIds?: string[]) {
  return PLACES.flatMap((place) =>
    place.tasters
      .filter((t) => t.visibility === "PUBLIC" && t.tasterId !== ME && (!tasterIds || tasterIds.includes(t.tasterId)))
      .map((t) => ({ place, tasterId: t.tasterId, time: Date.parse(t.recordedAt) })),
  ).sort((left, right) => right.time - left.time);
}

/** 위·경도 두 점 사이 거리(m). 서버 PlaceBrowseService.distanceMeters와 같은 하버사인 식입니다. */
function meters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

/** 내가 하트·다녀온 곳·별로였던 곳으로 표시한 장소 ID입니다(아래 likes·visits·dislikes 예시와 같음). */
const MARKED_IDS = ["p8", "p5", "p3", "p9", "p1", "p4", "p6", "p2", "p10", "p11", "p12", "p7"];

/** 로그인 없이 보기의 공개 주소 예시 응답입니다(서버 공개 컨트롤러와 같은 규칙: 공개 기록만, 개인 값 없음). */
/** 분류별 고를 수 있는 수입니다(커뮤니티 V2__operation_settings.sql의 처음 값과 같음). */
const TAG_LIMITS = [
  { tagGroup: "CUISINE", profileMax: 5, recordMax: 5 },
  { tagGroup: "TASTE", profileMax: 5, recordMax: 5 },
  { tagGroup: "CAFE", profileMax: 5, recordMax: 5 },
  { tagGroup: "TRAVEL", profileMax: 10, recordMax: 10 },
  { tagGroup: "MOOD", profileMax: 10, recordMax: 10 },
  { tagGroup: "OCCASION", profileMax: 10, recordMax: 10 },
  { tagGroup: "VISIT", profileMax: 10, recordMax: 5 },
];

/** 약관 보드(17-03)용 앞부분입니다. 실제 본문은 커뮤니티 DB policy_documents에 있습니다. */
const POLICY_BODY = [
  "## 제1조 (목적)",
  '이 약관은 (준비 중)(이하 "운영자")가 제공하는 맛다공 서비스를 이용할 때 운영자와 이용자의 권리, 의무, 책임을 정합니다.',
  "## 제2조 (용어)",
  "- 맛다공: 직접 다녀온 맛집을 기록하고, 입맛이 맞는 맛객의 기록을 구독해 보는 서비스예요.",
  "- 맛객: 맛다공에 가입해 맛집을 기록하는 이용자예요.",
  "## 제3조 (약관의 효력과 변경)",
  "이 약관은 앱에 게시하면 효력이 생겨요. 약관을 바꿀 때는 시행 7일 전부터 앱에 알려요.",
].join("\n");

function respondPublic(api: string, query: URLSearchParams): unknown {
  if (api === "/taste-tags") return { groups: TAG_LIMITS, tags: TAGS };
  if (api === "/app-settings") {
    return {
      avoidRuleText: "맛객 3명 이상이 기록한 맛집에서 3분의 2 이상이 같은 조건을 고르면 지도와 목록에서 빼 드려요.",
    };
  }
  if (api === "/subscription-plans") return [{ termMonths: 1, priceAmt: 0 }];
  const policyMatch = api.match(/^\/policies\/(terms|privacy)$/);
  if (policyMatch) {
    const isTerms = policyMatch[1] === "terms";
    return {
      title: isTerms ? "이용약관" : "개인정보 처리방침",
      summary: isTerms
        ? "맛다공을 쓰는 동안 서로 지킬 약속이에요."
        : "맛다공이 어떤 정보를 왜 모으고, 언제 지우는지 알려 드려요.",
      body: POLICY_BODY,
      effectiveLabel: "정식 출시일",
      draft: true,
    };
  }
  const onlyPublic = (p: (typeof PLACES)[number]) => ({
    ...p,
    tasters: p.tasters.filter((t) => t.visibility === "PUBLIC"),
  });
  const publicRecord = placeRecord(api, true);
  if (publicRecord) return publicRecord;
  const placeMatch = api.match(/^\/places\/(p\d+)$/);
  if (placeMatch) {
    const place = PLACES.find((p) => p.id === placeMatch[1]);
    if (!place || !onlyPublic(place).tasters.length)
      throw new Response(JSON.stringify({ detail: "장소를 찾을 수 없어요." }), { status: 404 });
    return crowdDetail(onlyPublic(place));
  }
  const tasterMatch = api.match(/^\/places\/tasters\/(.+)$/);
  if (tasterMatch) {
    const id = decodeURIComponent(tasterMatch[1]);
    return PLACES.filter((p) => p.tasters.some((t) => t.tasterId === id && t.visibility === "PUBLIC")).map(onlyPublic);
  }
  if (api === "/tasters") {
    const ids = (query.get("ids") ?? "").split(",");
    return TASTERS.filter((t) => ids.includes(t.tasterId)).map((t) => ({
      ...t,
      matchScore: null,
      trustScore: null,
      trustLevel: null,
    }));
  }
  return undefined;
}

/**
 * 화면별로 나눠 받는 장소 조회의 예시 응답입니다(서버 PlaceBrowseService·PlaceQueryService.search와 같은 규칙).
 * 조회만 하는 POST(피드·스토리·맛객 숫자)도 여기서 답합니다.
 */
function respondBrowse(method: string, api: string, query: URLSearchParams, body: Record<string, unknown>): unknown {
  if (method === "GET" && api === "/places") {
    const q = query.get("q") ?? "";
    if (q) return PLACES.filter((p) => p.name.includes(q));
    const [south, west, north, east] = ["south", "west", "north", "east"].map((key) => Number(query.get(key)));
    if (!query.has("south")) return [];
    return PLACES.filter(
      (p) => p.latitude >= south && p.latitude <= north && p.longitude >= west && p.longitude <= east,
    );
  }
  if (method === "GET" && api === "/places/marked") return PLACES.filter((p) => MARKED_IDS.includes(p.id));
  const tasterMatch = api.match(/^\/places\/tasters\/(.+)$/);
  if (method === "GET" && tasterMatch) {
    const id = decodeURIComponent(tasterMatch[1]);
    return PLACES.filter((p) => p.tasters.some((t) => t.tasterId === id && t.visibility === "PUBLIC"));
  }
  if (method === "POST" && api === "/places/feed") {
    const all = publicRecords(body.tasterIds as string[] | undefined);
    const start = typeof body.before === "string" ? Number(body.before) : 0;
    const limit = Number(body.limit) || 10;
    const shown = all.slice(start, start + limit);
    return {
      items: shown.map(({ place, tasterId }) => ({ place, tasterId })),
      nextBefore: start + limit < all.length ? String(start + limit) : null,
    };
  }
  if (method === "POST" && api === "/places/stories") {
    const since = Date.parse(String(body.since));
    const rank = new Map<string, number>();
    return publicRecords(body.tasterIds as string[])
      .filter(({ tasterId, time }) => {
        const next = (rank.get(tasterId) ?? 0) + 1;
        rank.set(tasterId, next);
        return next <= 30 && (next <= 3 || time >= since);
      })
      .map(({ place, tasterId }) => ({ place, tasterId }));
  }
  if (method === "POST" && api === "/places/taster-stats") {
    const latitude = body.latitude as number | undefined;
    const longitude = body.longitude as number | undefined;
    const areas = (body.areas as { sidoNames: string[]; parts: string[] }[] | undefined) ?? [];
    const stats = new Map<string, { recordCount: number; cafeCount: number; nearbyCount: number; areaCount: number }>();
    publicRecords().forEach(({ place, tasterId }) => {
      const item = stats.get(tasterId) ?? { recordCount: 0, cafeCount: 0, nearbyCount: 0, areaCount: 0 };
      item.recordCount += 1;
      if (/카페|디저트|베이커리|간식|제과/.test(place.category)) item.cafeCount += 1;
      if (
        latitude !== undefined &&
        longitude !== undefined &&
        meters(latitude, longitude, place.latitude, place.longitude) <= 5_000
      )
        item.nearbyCount += 1;
      const words = place.address.trim().split(/\s+/);
      if (areas.some((area) => area.sidoNames.includes(words[0]) && area.parts.every((part) => words.includes(part))))
        item.areaCount += 1;
      stats.set(tasterId, item);
    });
    return [...stats].map(([tasterId, item]) => ({ tasterId, ...item }));
  }
  return undefined;
}

/** 조회만 하는 POST(피드·스토리·맛객 숫자)입니다. 저장 실패(?fail=save)에서도 실패시키지 않습니다. */
const READ_ONLY_POSTS = ["/places/feed", "/places/stories", "/places/taster-stats"];

/** 주소(메서드 포함)에 맞는 예시 응답입니다. undefined면 본문 없는 204로 답합니다. */
function respond(method: string, path: string, query: URLSearchParams, body: Record<string, unknown> = {}): unknown {
  const shouldFail = params.get("fail") === "save" && method !== "GET";
  // 사용자가 누르는 저장(기록·프로필·구독·신고·제보·하트·다녀온 곳·별로였어요·공개 범위·기록 지우기)을 모두 실패시킵니다.
  // 앱이 스스로 부르는 것은 빼습니다: 시작할 때의 프로필 확인(POST /users/me/profile, 실패하면 앱이 처음부터 멈춤)과
  // 상세를 열 때 남기는 최근 본 곳(POST /places/recent).
  const isAutomatic =
    (method === "POST" && path.endsWith("/users/me/profile")) ||
    path.endsWith("/places/recent") ||
    READ_ONLY_POSTS.some((readOnly) => path.endsWith(readOnly));
  if (shouldFail && !isAutomatic) {
    throw new Response(JSON.stringify({ detail: "저장하지 못했어요. 잠시 후 다시 시도해 주세요." }), { status: 503 });
  }
  // 로그인 없이 보기(?guest=1)의 공개 주소(서버 /api/v1/public/**): 공개 기록만, 보는 사람 기준 값(취향 % · 신뢰)은 비웁니다.
  const publicApi = path.match(/^\/api\/v1\/public(\/.+)$/)?.[1];
  if (method === "GET" && publicApi) return respondPublic(publicApi, query);
  if (path.endsWith("/matdagong/membership")) {
    return { registered: true, displayName: NICKNAME, email: null, loginProviders: ["KAKAO"], profileImageUrl: null };
  }
  const api = path.replace(/^\/api\/v1/, "");
  // ?empty=1: 목록이 모두 빈 계정(빈 화면 안내·빈 목록 모양 확인용, 2026-12-04)
  if (method === "GET" && params.get("empty") === "1") {
    if (api === "/notifications") return notificationFeed([], query);
    if (api === "/notifications/unread-count") return { unreadCount: 0 };
    if (api === "/subscriptions/subscribers") return incomingPage([], query);
    if (["/places/marked"].includes(api) || api.startsWith("/places/tasters/")) return [];
    if (
      [
        "/places",
        "/places/records/mine",
        "/places/recent",
        "/places/drafts",
        "/places/likes",
        "/places/visits",
        "/places/dislikes",
        "/tasters",
        "/subscriptions",
      ].includes(api)
    )
      return [];
  }
  if (params.get("empty") === "1") {
    if (api === "/places/feed") return { items: [], nextBefore: null };
    if (api === "/places/stories" || api === "/places/taster-stats") return [];
  }
  const browsed = respondBrowse(method, api, query, body);
  if (browsed !== undefined) return browsed;
  // ?empty=subscriptions: 구독한 맛객만 없는 계정(피드 첫 사용 07-04 — 아래 "이런 맛객은 어때요?" 추천 맛객은 그대로 보임)
  if (method === "GET" && params.get("empty") === "subscriptions" && api === "/subscriptions") return [];
  if (method === "GET") {
    if (api === "/places/records/mine") return mine();
    if (api === "/places/recent")
      return [PLACES[1], PLACES[4], PLACES[2]].map((p, i) => ({ viewedAt: ago(i, 1), place: p }));
    if (api === "/places/drafts") return DRAFTS;
    if (api === "/places/likes")
      return marks([
        ["p8", 0],
        ["p5", 1],
        ["p3", 6],
        ["p9", 12],
      ]);
    if (api === "/places/visits")
      return marks([
        ["p1", 0],
        ["p4", 6],
        ["p6", 14],
        ["p2", 4],
        ["p10", 15],
        ["p11", 0],
        ["p12", 3],
      ]);
    if (api === "/places/dislikes") return marks([["p7", 5]]);
    // 카카오 ID로 맛다공 장소 찾기(PlaceController.getByProvider): 없으면 서버처럼 404입니다.
    const providerMatch = api.match(/^\/places\/providers\/KAKAO\/(.+)$/);
    if (providerMatch) {
      const known = PLACES.find((p) => p.providerPlaceId === decodeURIComponent(providerMatch[1]));
      if (!known) throw new Response(JSON.stringify({ detail: "맛다공에 아직 없는 가게예요." }), { status: 404 });
      return known;
    }
    const record = placeRecord(api, false);
    if (record) return record;
    const placeMatch = api.match(/^\/places\/(p\d+)$/);
    if (placeMatch) {
      const found = PLACES.find((p) => p.id === placeMatch[1]);
      return found && crowdDetail(found);
    }
    if (api === "/tasters") return TASTERS;
    // 서버처럼 고른 종류(?type=TAG|PLACE_INFO)의 제안만 돌려줍니다(TasteTagRequestService.mine).
    if (api === "/taste-tags/requests/mine") {
      return TAG_REQUESTS.filter((request) => request.requestType === query.get("type"));
    }
    if (api === "/subscriptions") return SUBSCRIPTIONS;
    if (api === "/subscriptions/subscribers") return incomingPage(INCOMING_ITEMS, query);
    if (api === "/notifications") return notificationFeed(NOTIFICATION_ITEMS, query);
    if (api === "/notifications/unread-count")
      return { unreadCount: NOTIFICATION_ITEMS.filter((item) => !item.readAt).length };
    if (api === "/notifications/settings") return { tasterNewPlace: true, newSubscriber: true, serviceNews: false };
    if (api === "/users/me/taster-reports") return [];
    if (api === "/users/me/moderation") return MODERATION;
    if (api.startsWith("/users/me/profile/nickname-availability")) return { available: true };
    if (api === "/users/me/profile") return PROFILE;
  }
  if (api === "/users/me/profile") return PROFILE;
  if (api === "/places/records" && (method === "POST" || method === "PUT")) {
    // 보드 11~12 흐름(연남 들기름국수를 공개로 기록)을 저장한 결과입니다.
    const saved = rec(
      ME,
      "들기름 향이 고소해서 자꾸 생각나요\n면이 쫄깃하고 들기름과 김가루가 듬뿍이라 끝까지 고소해요.",
      [{ name: "들기름막국수", price: 9500, photo: photo("cold-noodles") }],
      [photo("cold-noodles"), photo("pick-2"), photo("table")],
      [
        ["한식", "CUISINE"],
        ["면·국수", "CUISINE"],
        ["담백한", "TASTE"],
        ["가성비 좋은", "TASTE"],
      ],
      ["브레이크타임 있음", "친절 경험"],
      0,
    );
    return { ...PLACES[1], recordCount: 3, tasters: [saved, ...PLACES[1].tasters] };
  }
  if (api === "/places/wishes") return PLACES[1];
  // 가게 정보 제보(PlaceReportService): 캡처에서는 늘 새 제보로 받습니다.
  if (/^\/places\/[^/]+\/reports$/.test(api) && method === "POST") return { duplicate: false, memoUpdated: false };
  if (api === "/subscriptions" && method === "POST") return { replacedFreeNickname: null };
  return undefined;
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  const isApi = url.origin === location.origin && /^\/(api|auth-api|media)\//.test(url.pathname);
  if (!isApi) return realFetch(input, init);
  const method = (init?.method ?? "GET").toUpperCase();
  try {
    const requestBody = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    const body = respond(method, url.pathname, url.searchParams, requestBody);
    await new Promise((resolve) => setTimeout(resolve, 60));
    if (body === undefined) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (failure) {
    if (failure instanceof Response) return failure;
    throw failure;
  }
};

// 현재 위치는 연남동으로 고정하고, ?loc=denied면 권한 거부로 답합니다.
const isLocationDenied = params.get("loc") === "denied";
const position = { coords: { ...HERE, accuracy: 20 }, timestamp: NOW } as GeolocationPosition;
const denied = { code: 1, message: "denied", PERMISSION_DENIED: 1 } as GeolocationPositionError;
Object.defineProperty(navigator, "geolocation", {
  configurable: true,
  value: {
    getCurrentPosition: (ok: PositionCallback, fail?: PositionErrorCallback) =>
      setTimeout(() => (isLocationDenied ? fail?.(denied) : ok(position)), 30),
    watchPosition: (ok: PositionCallback, fail?: PositionErrorCallback) => {
      setTimeout(() => (isLocationDenied ? fail?.(denied) : ok(position)), 30);
      return 1;
    },
    clearWatch: () => {},
  },
});
const realQuery = navigator.permissions?.query.bind(navigator.permissions);
if (navigator.permissions) {
  navigator.permissions.query = (async (descriptor: PermissionDescriptor) =>
    descriptor.name === "geolocation"
      ? ({
          state: isLocationDenied ? "denied" : "granted",
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
        } as unknown as PermissionStatus)
      : realQuery!(descriptor)) as Permissions["query"];
}

// apiRequest가 탭 저장소의 토큰 만료 시각을 먼저 보므로 하루짜리 가짜 토큰을 넣습니다(서명 없음, 화면 표시용 subject만).
const fakeToken = `x.${btoa(JSON.stringify({ sub: ME })).replace(/=+$/, "")}.x`;
writeStorage(STORAGE_KEYS.accessToken, fakeToken, "session");
writeStorage(STORAGE_KEYS.tokenExpiry, String(NOW + DAY), "session");

// 카카오 가게 검색(기록하기 1단계·빠른 저장·내 지도 검색)은 실제 가게 대신 위 예시 가게와 아래 몇 곳으로 답합니다.
const kakaoResult = (
  id: string,
  name: string,
  category: string,
  address: string,
  latitude: number,
  longitude: number,
) => ({
  id,
  place_name: name,
  category_name: category,
  phone: "",
  address_name: address,
  road_address_name: "",
  x: String(longitude),
  y: String(latitude),
  place_url: "",
});
const KAKAO_PLACES = [
  ...PLACES.map((p) => kakaoResult(p.providerPlaceId, p.name, p.category, p.address, p.latitude, p.longitude)),
  kakaoResult(
    "8803",
    "연남 순두부",
    "음식점 > 한식 > 순두부",
    "서울 마포구 연남동 241-2",
    HERE.latitude + 0.0003,
    HERE.longitude + 0.0004,
  ),
  kakaoResult(
    "8804",
    "동교 김밥",
    "음식점 > 분식 > 김밥",
    "서울 마포구 동교동 150-1",
    HERE.latitude - 0.0008,
    HERE.longitude + 0.0002,
  ),
  kakaoResult(
    "8805",
    "망원 커피로스터스",
    "음식점 > 카페 > 커피전문점",
    "서울 마포구 연남동 390-4",
    HERE.latitude - 0.0011,
    HERE.longitude - 0.0016,
  ),
];
const distanceOf = (r: { x: string; y: string }) =>
  Math.hypot(Number(r.y) - HERE.latitude, (Number(r.x) - HERE.longitude) * 0.79);

function loadKakaoSdk(): Promise<void> {
  const key = import.meta.env.VITE_KAKAO_MAP_APP_KEY?.trim();
  if (!key) return Promise.resolve();
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services`;
    script.onload = () => window.kakao?.maps.load(() => resolve());
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

function fakeKakaoSearch() {
  const services = window.kakao?.maps.services;
  if (!services) return;
  const answer = (results: KakaoPlaceResult[], callback: KakaoPlacesCallback) =>
    setTimeout(() =>
      callback(
        results.sort((a, b) => distanceOf(a) - distanceOf(b)),
        results.length ? services.Status.OK : services.Status.ZERO_RESULT,
        { hasNextPage: false, totalCount: results.length, nextPage() {} },
      ),
    );
  class FakePlaces {
    categorySearch(code: string, callback: KakaoPlacesCallback) {
      answer(
        KAKAO_PLACES.filter((r) => r.category_name.includes("카페") === (code === "CE7")),
        callback,
      );
    }
    keywordSearch(keyword: string, callback: KakaoPlacesCallback) {
      answer(
        KAKAO_PLACES.filter((r) => r.place_name.includes(keyword.trim())),
        callback,
      );
    }
  }
  (services as unknown as { Places: unknown }).Places = FakePlaces;
}

applyTheme();
// 실제 카카오 지도 SDK를 먼저 불러 검색만 바꿔 둔 뒤 앱을 그립니다(앱의 loadMapSdk는 이미 불러온 SDK를 그대로 씀).
void loadKakaoSdk().then(() => {
  fakeKakaoSearch();
  // 앱 시작 화면(보드 02-01 · 02-03)은 React 전에 startupView가 DOM으로 그리므로 그 함수만 부릅니다.
  if (location.hash === "#start") return showStartupStatus();
  if (location.hash === "#login-error") return showSignInError();
  const root = createRoot(document.getElementById("root")!);
  // 가입 전 화면(보드 03 서비스 소개 · 04 가입)은 앱이 아니라 app/startupView가 그리므로 #intro · #signup이면 그 화면만 그립니다.
  // 가입 1단계 사진은 소셜 사진이 있는 계정처럼 보이게 예시 사람 사진을 줍니다.
  if (location.hash === "#intro") {
    root.render(<IntroScreen onComplete={() => {}} />);
    return;
  }
  if (location.hash === "#signup") {
    root.render(
      <SignupScreen
        accessToken={fakeToken}
        displayName="면요리탐험가"
        email=""
        profileImageUrl={location.origin + photo("taster-minji")}
        onBack={() => {}}
        onComplete={() => {}}
      />,
    );
    return;
  }
  // ?guest=1이면 공유 링크로 처음 온 사람의 로그인 없이 보기(app/GuestApp)를 그립니다(#place/p2, #profile/<맛객>).
  if (params.get("guest") === "1") {
    root.render(<GuestApp />);
    return;
  }
  root.render(<App accessToken={fakeToken} displayName={NICKNAME} loginProviders={["KAKAO"]} onLogout={() => {}} />);
});
