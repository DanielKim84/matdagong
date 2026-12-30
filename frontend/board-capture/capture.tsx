/**
 * 화면 보드(docs/ui/proposals/boards) 캡처 전용 진입점입니다. 개발 서버에서 http://localhost:5845/board-capture/#<화면> 으로 엽니다.
 * 실제 앱(App)을 그대로 그리고, 서버 요청(fetch)·현재 위치만 아래 문서용 예시 데이터로 바꿉니다. 로그인·서버·DB는 쓰지 않습니다.
 * 배포 빌드에는 들어가지 않습니다(vite build 입력은 frontend/index.html 하나).
 *
 * 앱 시작 화면은 #start(접속 중, 보드 02-01) · #login-error(로그인 오류, 02-03), 가입 전 화면은 #intro(서비스 소개) · #signup(가입 1~3단계)으로 엽니다.
 * 주소 뒤 검색어로 상태를 바꿉니다: ?loc=denied(위치 권한 거부), ?fail=save(사용자가 누르는 모든 저장 실패), ?empty=1(목록이 모두 빈 계정), ?empty=subscriptions(구독한 맛객만 없는 계정),
 * ?many=1(알림 45개 · 나를 구독한 사람 26명: 서버가 20개씩 나눠 주는 목록의 이어 받기 확인용, 연남 작은 식탁(p1)을 기록한 맛객 26명:
 * 맛집 상세 "맛객 N명 모두 보기"·이름 찾기와 20명이 넘는 맛객의 메뉴·태그를 고를 때 받는 것 확인용, 맛객 탭 28명: 20명씩 이어 받기 확인용,
 * 연남동 둘레 가게 48곳: 발견 목록·검색 결과·맛객 추천 맛집·피드를 서버가 20곳씩 나눠 줄 때의 이어 받기와 지도 묶음 마커 확인용),
 * ?fail=plans(구독 상품 받기 실패) · ?fail=mylist(내 장소 목록 받기 실패) · ?fail=more(나눠 받는 목록의 다음 묶음 받기 실패, ?many=1과 함께) ·
 * ?fail=stores(카카오 가게 검색 실패: 발견 "맛객 기록 없는 가게") · ?fail=pins(맛객 프로필 맛집 지도 받기 실패), ?plans=none(판매 중인 구독 상품 없음),
 * ?hidden=open|pending|rejected(신고로 가려진 내 프로필: 나 탭 안내 · 이의 신청), ?guest=1(로그인 없이 보기, #place/<id> · #profile/<맛객 ID>).
 * 보드용 캡처는 shoot.mjs가 이 페이지를 헤드리스 크롬으로 열어 자동으로 찍습니다.
 * 예시 데이터의 모양은 services/*.ts 응답 형식과 맞춥니다. 응답 형식이 바뀌면 여기도 함께 고칩니다. 이 파일은 tsconfig include(src)
 * 밖이라 평소 타입 검사를 받지 않으므로, 주요 응답(목록 줄 · 맛집 상세 · 구독 · 맛객)에는 satisfies로 앱 타입을 붙여 어긋나면 편집기에서 드러나게 했습니다.
 */
import { createRoot } from "react-dom/client";
import App from "../src/app/App";
import GuestApp from "../src/app/GuestApp";
import IntroScreen from "../src/screens/onboarding/IntroScreen";
import SignupScreen from "../src/screens/onboarding/SignupScreen";
import { showSignInError, showStartupStatus } from "../src/app/startupView";
import { STORAGE_KEYS, writeStorage } from "../src/utils/storage";
import { applyTheme } from "../src/theme/applyTheme";
import { isCafeCategory } from "../src/models/place";
import type { Place, PlaceSummary } from "../src/models/place";
import type { ActiveSubscription, IncomingSubscription, TasterSubscription } from "../src/models/community";
import { compareByTrust } from "../src/models/trust";
import { mainCategory } from "../src/utils/format";
import { localDayKey } from "../src/utils/dateGroups";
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
// 연남동 동진시장 근처. 아래 가게 좌표와 현재 위치를 같은 동네에 둡니다.
const HERE = { latitude: 37.5609, longitude: 126.9246 };

// 맛객 사진(avatar)은 서버 주소·http 주소만 그리므로(utils/profileMedia avatarSource) 전체 주소로 줍니다.
const TASTERS = [
  {
    tasterId: "t-minji",
    tasterName: "맛객 민지",
    avatar: location.origin + photo("taster-minji"),
    avatarVariant: 1,
    // 첫 배경은 앱 기본 배경 5번(한옥 골목, 밝고 큰 그림) — 08-03 프로필 위가 이 그림입니다(2026-12-10 사진 교체).
    // 08-01 큰 추천 카드는 아직 구독하지 않은 맛객 맨 앞이라 민지가 아니라 "디저트 소라"입니다.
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

const place = (id: string, name: string, category: string, address: string, offset: [number, number], tasters: Rec[]) =>
  ({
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
    tasters,
    // 서버 PlaceView·PlaceSummaryView는 폐업 여부를 늘 보냅니다(PlaceCard · PlaceOverview가 읽음).
    closed: false,
  }) satisfies Omit<Place, "tasters"> & { tasters: Rec[] };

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
// 내가 하트·다녀온 곳·별로였어요로 표시한 곳과 그날(며칠 전)입니다.
const LIKES: [string, number][] = [
  ["p8", 0],
  ["p5", 1],
  ["p3", 6],
  ["p9", 12],
];
const VISITS: [string, number][] = [
  ["p1", 0],
  ["p4", 6],
  ["p6", 14],
  ["p2", 4],
  ["p10", 15],
  ["p11", 0],
  ["p12", 3],
];
const DISLIKES: [string, number][] = [["p7", 5]];

// 빠른 저장한 곳입니다. 실제 서버처럼 빠른 저장은 다녀온 곳(visits)에도 함께 남고 맛다공 장소를 만듭니다.
// [장소, 며칠 전, 몇 시간 전]은 저장한 때입니다. 서버 응답(draft)에는 싣지 않고 내 장소 줄의 시각(at)으로만 씁니다.
const DRAFT_SAVED: [string, number, number][] = [
  ["p11", 0, 2],
  ["p12", 3, 0],
];
const DRAFTS = DRAFT_SAVED.map(([id]) => {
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
  };
});

// 커뮤니티 DB 태그 사전(taste_tags, 매장 이용 역할 visit_role 포함)의 처음 값을 그대로 옮겼습니다(커뮤니티 V1 마이그레이션).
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
    hiddenByReports: false,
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
    hiddenByReports: false,
    priceAmount: 0,
  },
] satisfies ActiveSubscription[];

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
] satisfies IncomingSubscription[];

const BASE_NOTIFICATIONS = [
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
];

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
  // 발견 목록·지도·맛객 추천 맛집·피드의 20곳씩 이어 받기를 확인하도록 연남동 둘레에 가게 48곳을 더 둡니다(골목탐험가 준·디저트 소라가
  // 번갈아 기록, 준은 추천 맛집이 20곳을 넘음). 넓게 보면 지도 묶음 마커가 됩니다.
  Array.from({ length: 48 }, (_, index) => {
    const isCafe = index % 2 === 1;
    PLACES.push(
      place(
        `p${100 + index}`,
        `연남 골목 ${isCafe ? "카페" : "밥집"} ${index + 1}`,
        isCafe ? "음식점 > 카페 > 디저트카페" : "음식점 > 한식 > 백반",
        `연남동 ${300 + index}`,
        [((index % 8) - 4) * 0.0009, (Math.floor(index / 8) - 3) * 0.0011],
        [
          rec(
            isCafe ? "t-sora" : "t-jun",
            isCafe ? "골목 안쪽이라 조용한 카페예요" : "점심 백반이 든든해요",
            [],
            [],
            [[isCafe ? "디저트·케이크" : "한식", "CUISINE"]],
            [],
            20 + index,
          ),
        ],
      ),
    );
  });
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
type MockNotification = Omit<(typeof BASE_NOTIFICATIONS)[number], "targetType" | "targetId" | "readAt"> & {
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
  : BASE_NOTIFICATIONS;
/** 알림함 응답(서버 NotificationService.list): 한 묶음과 전체 기준 수입니다. 날마다 수는 서버가 요청한 시간대로 세듯 기기 시간대 날짜로 셉니다. */
function notificationFeed(items: typeof NOTIFICATION_ITEMS, query: URLSearchParams) {
  const days = new Map<string, number>();
  items.forEach((item) => {
    const day = localDayKey(item.createdAt)!;
    days.set(day, (days.get(day) ?? 0) + 1);
  });
  return {
    ...slicePage(items, query),
    unreadCount: items.filter((item) => !item.readAt).length,
    totalCount: items.length,
    dayCounts: [...days].map(([day, count]) => ({ day, count })),
  };
}

const INCOMING_ITEMS: IncomingSubscription[] = isMany
  ? [
      ...INCOMING,
      ...Array.from(
        { length: 23 },
        (_, index): IncomingSubscription => ({
          subscriptionId: `many-${index}`,
          subscriberAccountId: `u-many-${index}`,
          subscriberNickname: `구독자${index + 1}`,
          avatar: location.origin + shot("bibimbap"),
          avatarVariant: (index % 6) + 1,
          subscriptionType: index < 6 ? "PAID" : "FREE",
          subscribedAt: ago(index + 2, 0),
          autoRenew: true,
        }),
      ),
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

/** ?many=1에서 연남 작은 식탁(p1)을 기록한 맛객들의 프로필(맛객 탭 둘러보기가 20명을 넘게)입니다. */
const crowdProfiles = () =>
  isMany
    ? CROWD_NAMES.map((name, index) => ({
        tasterId: `t-crowd-${index}`,
        tasterName: name,
        avatar: "",
        avatarVariant: (index % 6) + 1,
        profileCoverUrls: [] as string[],
        activityScope: index % 5 === 0 ? "TRAVEL" : "LOCAL",
        activityRegions: ["연남동"],
        intro: null as string | null,
        subscriberCount: 30 - index,
        profileTags: ["한식", "담백한"],
        matchScore: index % 3 === 0 ? 40 + index : null,
        trustScore: null as number | null,
        trustLevel: null as string | null,
      }))
    : [];

/** 맛객 분야(서버 TasterView.kind): 공개 기록 가운데 카페·디저트 가게가 절반을 넘으면 카페·디저트, 못 미치면 식당, 반반이면 둘 다입니다. */
const kindOf = (cafeCount: number, recordCount: number) =>
  recordCount === 0
    ? null
    : cafeCount * 2 > recordCount
      ? "CAFE_DESSERT"
      : cafeCount * 2 < recordCount
        ? "RESTAURANT"
        : "BOTH";

/**
 * 서버 TasterView 모양의 맛객입니다(커뮤니티 TasterQuery). 공개 기록 수·분야는 예시 기록으로 세고, 내 주변·내 지역 기록 수는
 * scope를 넘겼을 때만 셉니다(서버 장소 모듈 TasterRecordCounts와 같은 규칙: 5km 안, 활동 지역 시·도와 그 아래 이름이 주소에 모두 있음).
 */
function tasterViews(scope?: Record<string, unknown>) {
  const latitude = scope?.latitude as number | undefined;
  const longitude = scope?.longitude as number | undefined;
  const areas = (scope?.areas as { sidoNames: string[]; parts: string[] }[] | undefined) ?? [];
  const records = publicRecords();
  return [...TASTERS, ...crowdProfiles()].map((taster) => {
    const own = records.filter((record) => record.tasterId === taster.tasterId);
    const cafeCount = own.filter(({ place }) => isCafeCategory(place.category)).length;
    const recordCount = own.length;
    const nearby = own.filter(
      ({ place }) =>
        latitude !== undefined &&
        longitude !== undefined &&
        meters(latitude, longitude, place.latitude, place.longitude) <= 5_000,
    ).length;
    const inArea = own.filter(({ place }) => {
      const words = place.address.trim().split(/\s+/);
      return areas.some(
        (area) => area.sidoNames.includes(words[0]) && area.parts.every((part) => words.includes(part)),
      );
    }).length;
    return {
      ...taster,
      recordCount,
      kind: kindOf(cafeCount, recordCount),
      scopeRecordCount: scope?.scope === "NEARBY" ? nearby : scope?.scope === "MY_AREA" ? inArea : null,
    };
  });
}

/**
 * 내 계정의 맛객 정보입니다(GET /tasters/{내 ID}, 내 공개 프로필의 "주요 분야"·기록 수). 서버처럼 나와 견주는 값(취향 % · 신뢰)은 없고
 * 분야는 내 공개 기록의 가게 분류로 정합니다. 맛객 탭 둘러보기에는 넣지 않습니다(서버도 다른 맛객만 줌).
 */
function myTasterView(): ReturnType<typeof tasterViews>[number] {
  const own = PLACES.filter((p) => p.tasters.some((t) => t.tasterId === ME && t.visibility === "PUBLIC"));
  const cafeCount = own.filter((p) => isCafeCategory(p.category)).length;
  return {
    tasterId: ME,
    tasterName: PROFILE.nickname,
    avatar: PROFILE.profileImgUrl,
    avatarVariant: PROFILE.avatarVariant,
    profileCoverUrls: PROFILE.profileCoverUrls,
    activityScope: PROFILE.activityScope,
    activityRegions: PROFILE.activityRegions,
    intro: PROFILE.intro,
    subscriberCount: INCOMING_ITEMS.length,
    profileTags: PROFILE.profileTags,
    matchScore: null,
    trustScore: null,
    trustLevel: null,
    recordCount: own.length,
    kind: kindOf(cafeCount, own.length),
    scopeRecordCount: null,
  };
}

/** 로그인 없이 보는 맛객(서버 /public/tasters): 보는 사람과 견주는 값은 비웁니다. */
const publicView = (taster: ReturnType<typeof tasterViews>[number]) => ({
  ...taster,
  matchScore: null,
  trustScore: null,
  trustLevel: null,
});

/**
 * 맛객 탭 둘러보기·검색 한 묶음(서버 TasterService.browse와 같은 규칙): 공개 기록이 있는 다른 맛객만, 검색어가 있으면 다른 조건 없이
 * 이름이 맞는 맛객 먼저 → 추천순, 없으면 분야·지역·구독 여부(tasteOrTrustOnly면 취향이 겹치거나 믿고 가는 맛객만)로 거르고 고른 정렬로 줄 세워 20명씩 줍니다(cursor는 앞에서 몇 번째부터인지).
 */
function browseTasters(body: Record<string, unknown>) {
  const query = String(body.query ?? "").trim();
  const subscribed = new Set(SUBSCRIPTIONS.map((subscription) => subscription.targetAccountId));
  const listed = tasterViews(query ? undefined : body).filter((taster) => taster.recordCount > 0);
  const hasTravelers = listed.some((taster) => taster.activityScope !== "LOCAL");
  const bySubscribers = (left: (typeof listed)[number], right: (typeof listed)[number]) =>
    right.subscriberCount - left.subscriberCount || right.recordCount - left.recordCount;
  const byTaste = (left: (typeof listed)[number], right: (typeof listed)[number]) =>
    compareByTrust(left as never, right as never) || bySubscribers(left, right);
  let items: typeof listed;
  if (query) {
    const words = query.toLowerCase().split(/\s+/);
    const text = (taster: (typeof listed)[number]) =>
      [taster.tasterName, taster.intro ?? "", ...taster.activityRegions, ...taster.profileTags].join(" ").toLowerCase();
    const nameHit = (taster: (typeof listed)[number]) =>
      Number(words.every((word) => taster.tasterName.toLowerCase().includes(word)));
    items = listed
      .filter((taster) => words.every((word) => text(taster).includes(word)))
      .sort((left, right) => nameHit(right) - nameHit(left) || byTaste(left, right));
  } else {
    const focus = body.focus ?? "ALL";
    const scope = body.scope ?? "ALL";
    const subscription = body.subscription ?? "ALL";
    items = listed
      .filter((taster) => focus === "ALL" || taster.kind === focus || taster.kind === "BOTH")
      .filter((taster) =>
        scope === "TRAVEL"
          ? taster.activityScope !== "LOCAL"
          : scope === "NEARBY" || scope === "MY_AREA"
            ? (taster.scopeRecordCount ?? 0) > 0
            : true,
      )
      .filter((taster) => subscription === "ALL" || subscribed.has(taster.tasterId) === (subscription === "SUBSCRIBED"))
      .filter(
        (taster) => body.tasteOrTrustOnly !== true || (taster.matchScore ?? 0) > 0 || taster.trustLevel === "TRUSTED",
      )
      .sort(
        body.sort === "SUBSCRIBERS"
          ? bySubscribers
          : body.sort === "RECORDS"
            ? (left, right) =>
                (right.scopeRecordCount ?? 0) - (left.scopeRecordCount ?? 0) ||
                right.recordCount - left.recordCount ||
                right.subscriberCount - left.subscriberCount
            : byTaste,
      );
  }
  const page = slicePage(items, new URLSearchParams(typeof body.cursor === "string" ? { cursor: body.cursor } : {}));
  // 큰 추천 카드의 맛객: 같은 조건·순서에서 아직 구독하지 않은 맛객 가운데 맨 앞(검색·이어 받기·"구독 중"만 볼 때는 없음)
  const featured =
    query || body.cursor || body.subscription === "SUBSCRIBED"
      ? null
      : (items.find((taster) => !subscribed.has(taster.tasterId)) ?? null);
  return { ...page, totalCount: items.length, hasTravelers, featured };
}

/** 위·경도 두 점 사이 거리(m). 서버 common GeoDistance.meters와 같은 하버사인 식입니다(지구 반지름은 서버 6,371,008.8m, 예시는 6,371,000m). */
function meters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

/** 하트(가볼 곳)·별로였던 곳입니다. 서버처럼 발견에서 뺍니다. */
const DISCOVER_HIDDEN_IDS = [...LIKES, ...DISLIKES].map(([id]) => id);

type MockPlace = (typeof PLACES)[number];
const subscribedIds = () => new Set(SUBSCRIPTIONS.map((subscription) => subscription.targetAccountId));
const profileOf = (tasterId: string) => [...TASTERS, ...crowdProfiles()].find((taster) => taster.tasterId === tasterId);
/** 나를 뺀 다른 맛객의 공개 기록(서버 목록 줄 recordCount가 세는 기록)입니다. */
const otherPublic = (p: MockPlace) => p.tasters.filter((t) => t.tasterId !== ME && t.visibility === "PUBLIC");

/** 서버 TasterAffinity.leadOrder처럼: 믿고 가는 맛객 → 구독한 맛객 → 취향 % > 0 → 나머지, 같은 단계는 신뢰(없으면 취향) % → 최신. */
function leadKey(record: Rec): [number, number, number] {
  const profile = profileOf(record.tasterId);
  const tier =
    profile?.trustLevel === "TRUSTED"
      ? 0
      : subscribedIds().has(record.tasterId)
        ? 1
        : (profile?.matchScore ?? 0) > 0
          ? 2
          : 3;
  return [tier, -(profile?.trustScore ?? profile?.matchScore ?? 0), -Date.parse(record.recordedAt)];
}
const byLead = (left: Rec, right: Rec) => {
  const [a, b] = [leadKey(left), leadKey(right)];
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
};

/** 목록 카드의 기록 하나(서버 RecordSummaryView)입니다. */
const briefOf = (record: Rec) => ({
  tasterId: record.tasterId,
  tasterName: record.tasterName,
  note: record.note,
  photo: record.photos[0] ?? null,
  visibility: record.visibility,
  recordedAt: record.recordedAt,
  editedAt: record.editedAt,
});

/**
 * 목록 줄(서버 PlaceSummaryView)입니다. lead를 주지 않으면 서버 추천 순서의 첫 다른 맛객 기록, withMine이면 내 기록도 담습니다.
 * records는 세고 대표를 고를 기록(발견 구독 여부 칩)이고, 주지 않으면 다른 맛객의 공개 기록 전부입니다.
 */
function summaryOf(p: MockPlace, options: { lead?: Rec | null; withMine?: boolean; records?: Rec[] } = {}) {
  const { tasters, ...info } = p;
  const records = options.records ?? otherPublic(p);
  const lead = options.lead !== undefined ? options.lead : ([...records].sort(byLead)[0] ?? null);
  const mine = options.withMine ? tasters.find((t) => t.tasterId === ME) : undefined;
  const subscribedRecords = otherPublic(p)
    .filter((t) => subscribedIds().has(t.tasterId))
    .sort((left, right) => Date.parse(right.recordedAt) - Date.parse(left.recordedAt));
  return {
    ...info,
    recordCount: records.length,
    photo: lead?.photos[0] ?? mine?.photos[0] ?? records.flatMap((t) => t.photos)[0] ?? null,
    lead: lead ? briefOf(lead) : null,
    mine: mine ? briefOf(mine) : null,
    // 구독한 맛객 가운데 공개 기록을 남긴 수와 가장 나중에 기록한 한 명(서버 PlaceSummaryLoader, 대표 맛객과 따로 셈)
    subscribedCount: subscribedRecords.length,
    subscribedTasterId: subscribedRecords[0]?.tasterId ?? null,
  } satisfies PlaceSummary;
}

/** 그 맛객의 공개 기록이 있는 장소를 최신순으로 20곳씩(서버 PlaceBrowseService.byTaster, 줄의 lead가 그 맛객의 기록)입니다. */
function tasterPlaces(tasterId: string, query: URLSearchParams) {
  const rows = PLACES.flatMap((p) => {
    const record = p.tasters.find((t) => t.tasterId === tasterId && t.visibility === "PUBLIC");
    return record ? [{ p, record }] : [];
  }).sort((left, right) => Date.parse(right.record.recordedAt) - Date.parse(left.record.recordedAt));
  const page = slicePage(rows, query);
  return { ...page, items: page.items.map(({ p, record }) => summaryOf(p, { lead: record })) };
}

/**
 * 맛객 프로필 "맛집 지도"의 핀(서버 PlaceBrowseService.tasterPins): 범위가 없으면 수와 감싸는 범위만, 있으면 그 안의 핀입니다.
 * 보는 사람이 그 맛객 본인이면(viewerId, 로그인 없이 보기는 없음) 나만 보기 기록의 장소도 넣습니다.
 */
function tasterPins(tasterId: string, query: URLSearchParams, viewerId?: string) {
  const rows = PLACES.filter((p) =>
    p.tasters.some((t) => t.tasterId === tasterId && (t.visibility === "PUBLIC" || tasterId === viewerId)),
  );
  if (!rows.length) return { pins: [], clusters: [], totalCount: 0, bounds: null };
  const lats = rows.map((p) => p.latitude);
  const lngs = rows.map((p) => p.longitude);
  const box = ["south", "west", "north", "east"].map((name) => query.get(name));
  const [south, west, north, east] = box.map(Number);
  return {
    pins: box.some((value) => value === null)
      ? []
      : rows
          .filter((p) => p.latitude >= south && p.latitude <= north && p.longitude >= west && p.longitude <= east)
          .map((p) => ({ id: p.id, name: p.name, latitude: p.latitude, longitude: p.longitude })),
    clusters: [],
    totalCount: rows.length,
    bounds: { south: Math.min(...lats), west: Math.min(...lngs), north: Math.max(...lats), east: Math.max(...lngs) },
  };
}

type DiscoverBody = Record<string, unknown>;
const words = (body: DiscoverBody) =>
  String(body.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
const inArea = (p: MockPlace, body: DiscoverBody) =>
  typeof body.south === "number" &&
  p.latitude >= (body.south as number) &&
  p.latitude <= (body.north as number) &&
  p.longitude >= (body.west as number) &&
  p.longitude <= (body.east as number);

/**
 * 서버 PlaceDiscoverService의 거르기입니다: 다른 맛객의 공개 기록이 있는 곳만, 하트·별로였던 곳은 빼고, 분야(가게 분류)에 맞는 곳에서 구독 여부 칩의 기록만 남겨
 * 음식 종류·탐색 태그·매장 이용을 그 기록으로 봅니다. where가 장소 범위(지도 범위와 그 안의 검색어·한 곳)를 정합니다.
 */
function discoverMatches(body: DiscoverBody, where: (p: MockPlace) => boolean) {
  const subscribed = subscribedIds();
  const scope = body.scope ?? "ALL";
  const tags = (body.tags as string[] | undefined) ?? [];
  const conditions = (body.conditions as string[] | undefined) ?? [];
  const cuisines = (body.cuisines as string[] | undefined) ?? [];
  return PLACES.flatMap((p) => {
    if (DISCOVER_HIDDEN_IDS.includes(p.id) || !where(p)) return [];
    if (body.focus === "RESTAURANT" && isCafeCategory(p.category)) return [];
    if (body.focus === "CAFE_DESSERT" && !isCafeCategory(p.category)) return [];
    const records = otherPublic(p).filter(
      (record) => scope === "ALL" || subscribed.has(record.tasterId) === (scope === "SUBSCRIBED"),
    );
    if (!records.length) return [];
    const recordTags = new Set(records.flatMap((record) => record.tags));
    const recordConditions = new Set(records.flatMap((record) => record.visitConditions));
    if (cuisines.length && !cuisines.some((name) => recordTags.has(name))) return [];
    if (!tags.every((tag) => recordTags.has(tag))) return [];
    if (!conditions.every((condition) => recordConditions.has(condition))) return [];
    return [{ p, records, lead: [...records].sort(byLead)[0] }];
  });
}

/** 발견 목록 한 묶음(서버 PlaceDiscoverService.list): 지도 범위 안(검색어가 있으면 그 안에서 찾음)을 추천순·가까운순으로 줄 세워 20곳씩, 첫 묶음부터 전체 수입니다. */
function discoverList(body: DiscoverBody) {
  const searched = words(body);
  const placeId = typeof body.placeId === "string" ? body.placeId : null;
  const where = (p: MockPlace) =>
    placeId
      ? p.id === placeId
      : inArea(p, body) &&
        searched.every((word) => [p.name, p.category, p.address].join(" ").toLowerCase().includes(word));
  const matches = discoverMatches(body, where);
  const hasPosition = typeof body.latitude === "number" && typeof body.longitude === "number";
  const distance = (p: MockPlace) =>
    hasPosition ? meters(body.latitude as number, body.longitude as number, p.latitude, p.longitude) : 0;
  const sorted = [...matches].sort((left, right) => {
    if (body.sort === "DISTANCE" && hasPosition) return distance(left.p) - distance(right.p);
    const [a, b] = [leadKey(left.lead), leadKey(right.lead)];
    return (
      a[0] - b[0] || a[1] - b[1] || right.records.length - left.records.length || distance(left.p) - distance(right.p)
    );
  });
  const isFirst = typeof body.cursor !== "string";
  const page = slicePage(sorted, new URLSearchParams(isFirst ? {} : { cursor: body.cursor as string }));
  return {
    items: page.items.map(({ p, records, lead }) => summaryOf(p, { records, lead })),
    nextCursor: page.nextCursor,
    totalCount: matches.length,
  };
}

/**
 * 발견 지도 핀과 묶음(서버 PlaceDiscoverService.pins): 목록과 같은 거르기로 지도 범위 안만, 배율 7 이상은 모두 묶음, 그보다 가까우면
 * 100곳까지 핀, 넘으면 핀 크기 칸으로 묶습니다. 핀 얼굴은 구독한 맛객 → 믿고 가는 맛객 → 최신 기록입니다.
 */
function discoverPinsOf(body: DiscoverBody) {
  const searched = words(body);
  const matches = discoverMatches(
    body,
    (p) =>
      inArea(p, body) &&
      searched.every((word) => [p.name, p.category, p.address].join(" ").toLowerCase().includes(word)),
  );
  const subscribed = subscribedIds();
  const pinOf = ({ p, records }: (typeof matches)[number]) => {
    const face = [...records].sort(
      (left, right) =>
        Number(subscribed.has(right.tasterId)) - Number(subscribed.has(left.tasterId)) ||
        Number(profileOf(right.tasterId)?.trustLevel === "TRUSTED") -
          Number(profileOf(left.tasterId)?.trustLevel === "TRUSTED") ||
        Date.parse(right.recordedAt) - Date.parse(left.recordedAt),
    )[0];
    const profile = profileOf(face.tasterId);
    return {
      id: p.id,
      name: p.name,
      latitude: p.latitude,
      longitude: p.longitude,
      kind: records.some((record) => subscribed.has(record.tasterId)) ? "SUBSCRIBED" : "OTHER",
      trusted: records.some((record) => profileOf(record.tasterId)?.trustLevel === "TRUSTED"),
      tasterId: face.tasterId,
      tasterName: profile?.tasterName ?? face.tasterName,
      avatar: profile?.avatar || null,
      avatarVariant: profile?.avatarVariant ?? 1,
    };
  };
  const zoom = Number(body.zoomLevel) || 0;
  const group = (cell: number) => {
    const cells = new Map<string, typeof matches>();
    matches.forEach((match) => {
      const key = `${Math.floor(match.p.latitude / cell)}:${Math.floor(match.p.longitude / cell)}`;
      cells.set(key, [...(cells.get(key) ?? []), match]);
    });
    return [...cells.values()];
  };
  const clusterOf = (members: typeof matches) => ({
    latitude: members.reduce((sum, { p }) => sum + p.latitude, 0) / members.length,
    longitude: members.reduce((sum, { p }) => sum + p.longitude, 0) / members.length,
    count: members.length,
  });
  const cell = 0.018 * 2 ** (zoom - 7);
  if (zoom >= 7) return { pins: [], clusters: group(cell).map(clusterOf) };
  if (matches.length <= 100) return { pins: matches.map(pinOf), clusters: [] };
  const cells = group(cell / 4);
  return {
    pins: cells.filter((members) => members.length === 1).map((members) => pinOf(members[0])),
    clusters: cells.filter((members) => members.length > 1).map(clusterOf),
  };
}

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

/** 로그인 없이 보기의 공개 주소 예시 응답입니다(서버 공개 컨트롤러와 같은 규칙: 공개 기록만, 개인 값 없음). */
function respondPublic(api: string, query: URLSearchParams): unknown {
  if (api === "/taste-tags") return { groups: TAG_LIMITS, tags: TAGS };
  if (api === "/app-settings") {
    return {
      avoidRuleText: "맛객 3명 이상이 기록한 맛집에서 3분의 2 이상이 같은 조건을 고르면 지도와 목록에서 빼 드려요.",
      operatorName: "코드릭스(CodeRix)",
      contactEmail: "help@matdagong.example",
      privacyOfficer: "김맛객 대표",
    };
  }
  if (api === "/subscription-plans") {
    if (FAIL === "plans") throw LOAD_FAILURE();
    return params.get("plans") === "none" ? [] : [{ termMonths: 1, priceAmt: 0 }];
  }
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
  const pinsMatch = api.match(/^\/places\/tasters\/(.+)\/pins$/);
  if (pinsMatch) {
    if (FAIL === "pins") throw LOAD_FAILURE();
    return tasterPins(decodeURIComponent(pinsMatch[1]), query);
  }
  const tasterMatch = api.match(/^\/places\/tasters\/(.+)$/);
  if (tasterMatch) return tasterPlaces(decodeURIComponent(tasterMatch[1]), query);
  if (api === "/tasters") return tastersByIds(query).map(publicView);
  return undefined;
}

/** GET /tasters?ids= 처럼 요청한 순서대로, 없는 맛객은 빼고 줍니다. */
function tastersByIds(query: URLSearchParams) {
  const views = tasterViews();
  return (query.get("ids") ?? "").split(",").flatMap((id) => views.filter((taster) => taster.tasterId === id));
}

/** 피드·스토리 카드(목록 줄, lead가 그 카드의 기록)입니다. */
const cardOf = ({ place: p, tasterId }: { place: MockPlace; tasterId: string }) =>
  summaryOf(p, { lead: p.tasters.find((t) => t.tasterId === tasterId) ?? null });

type MineRow = { p: MockPlace; at: string; category: "RECORD" | "VISITED" | "WISH" | null; hasDraft: boolean };
const MINE_KINDS = ["WISH", "RECORD", "TO_RECORD", "DRAFTS", "DISLIKED", "RECENT", "ALL"];
const CATEGORY_RANK = { RECORD: 0, VISITED: 1, WISH: 2 } as const;
const placeOf = (id: string) => PLACES.find((p) => p.id === id)!;
const myRecordOf = (p: MockPlace) => p.tasters.find((t) => t.tasterId === ME);

/**
 * 내 장소 갈래(서버 MyPlaceService의 my_cat): 내 기록 → 내 기록, 다녀온 곳(기록·별로였어요 없음) → 다녀온 곳, 하트(다녀온 곳·기록 없음)
 * → 가볼 곳입니다. 다녀온 곳의 시각은 빠른 저장한 때, 없으면 다녀온 곳이 된 때입니다.
 */
function myCategories(): MineRow[] {
  const recorded = new Set(mine().map((p) => p.id));
  const disliked = new Set(DISLIKES.map(([id]) => id));
  const visited = new Set(VISITS.map(([id]) => id));
  return [
    ...mine().map((p) => ({ p, at: myRecordOf(p)!.recordedAt, category: "RECORD" as const, hasDraft: false })),
    ...VISITS.filter(([id]) => !recorded.has(id) && !disliked.has(id)).map(([id, days]) => {
      const saved = DRAFT_SAVED.find(([draftId]) => draftId === id);
      return {
        p: placeOf(id),
        at: saved ? ago(saved[1], saved[2]) : ago(days),
        category: "VISITED" as const,
        hasDraft: !!saved,
      };
    }),
    ...LIKES.filter(([id]) => !recorded.has(id) && !visited.has(id)).map(([id, days]) => ({
      p: placeOf(id),
      at: ago(days),
      category: "WISH" as const,
      hasDraft: false,
    })),
  ];
}

/** 목록 종류의 줄입니다(최근 것부터, 전체는 갈래 순서 먼저). */
function mineRows(kind: string): MineRow[] {
  const cats = myCategories();
  const categoryOf = (id: string) => cats.find((row) => row.p.id === id)?.category ?? null;
  const rows =
    kind === "DISLIKED"
      ? DISLIKES.map(([id, days]) => ({ p: placeOf(id), at: ago(days), category: categoryOf(id), hasDraft: false }))
      : kind === "RECENT"
        ? [PLACES[1], PLACES[4], PLACES[2]].map((p, i) => ({
            p,
            at: ago(i, 1),
            category: categoryOf(p.id),
            hasDraft: false,
          }))
        : cats.filter((row) => {
            if (kind === "WISH") return row.category === "WISH";
            if (kind === "RECORD") return row.category === "RECORD";
            if (kind === "TO_RECORD") return row.category === "VISITED";
            if (kind === "DRAFTS") return row.category === "VISITED" && row.hasDraft;
            return true;
          });
  return rows.sort(
    (left, right) =>
      (kind === "ALL" ? CATEGORY_RANK[left.category!] - CATEGORY_RANK[right.category!] : 0) ||
      Date.parse(right.at) - Date.parse(left.at),
  );
}

/** 내 장소 목록 한 묶음(서버 MyPlaceService.list): 조건대로 거르고 20곳씩, 첫 묶음에 수·칩 값을 담습니다. */
function mineList(query: URLSearchParams) {
  const kind = query.get("kind") ?? "ALL";
  if (!MINE_KINDS.includes(kind))
    throw new Response(JSON.stringify({ detail: "목록을 확인해 주세요." }), { status: 400 });
  const all = mineRows(kind);
  const cuisineOf = (row: MineRow) => mainCategory(row.p.category);
  const visibilityOf = (row: MineRow) => myRecordOf(row.p)?.visibility ?? null;
  const cuisine = query.get("cuisine");
  const visibility = query.get("visibility");
  const from = query.get("from");
  const to = query.get("to");
  const placeId = query.get("placeId");
  const [south, west, north, east] = ["south", "west", "north", "east"].map((name) => query.get(name));
  const inArea = (row: MineRow) =>
    south === null ||
    west === null ||
    north === null ||
    east === null ||
    (row.p.latitude >= Number(south) &&
      row.p.latitude <= Number(north) &&
      row.p.longitude >= Number(west) &&
      row.p.longitude <= Number(east));
  const filtered = all.filter(
    (row) =>
      (!cuisine || cuisineOf(row) === cuisine) &&
      (!visibility || visibilityOf(row) === visibility) &&
      (!from || Date.parse(row.at) >= Date.parse(from)) &&
      (!to || Date.parse(row.at) < Date.parse(to)) &&
      inArea(row),
  );
  // 내 위치를 주면 가까운 곳부터입니다(서버 MyPlaceService.list near, 내 지도 목록 판의 "가까운순").
  const [nearLatitude, nearLongitude] = [query.get("latitude"), query.get("longitude")];
  if (nearLatitude !== null && nearLongitude !== null && !placeId) {
    const far = (row: MineRow) => meters(Number(nearLatitude), Number(nearLongitude), row.p.latitude, row.p.longitude);
    filtered.sort((left, right) => far(left) - far(right));
  }
  const start = Number(query.get("cursor") ?? 0);
  // 한 곳만 물으면(placeId) 줄만 그 한 곳이고, 수·날마다 수는 조건 전체 그대로입니다(서버 MyPlaceService.list와 같음).
  const shown = placeId ? filtered.filter((row) => row.p.id === placeId) : filtered.slice(start, start + 20);
  const days = new Map<string, number>();
  filtered
    .filter((row) => Date.parse(row.at) >= NOW - 16 * DAY)
    .forEach((row) => {
      const key = localDayKey(row.at)!;
      days.set(key, (days.get(key) ?? 0) + 1);
    });
  const first = start === 0 || !!placeId;
  return {
    items: shown.map((row) => ({
      at: row.at,
      category: row.category,
      place: summaryOf(row.p, { withMine: true }),
      draft:
        row.category === "VISITED"
          ? (DRAFTS.find((item) => item.providerPlaceId === row.p.providerPlaceId) ?? null)
          : null,
    })),
    nextCursor: !placeId && start + 20 < filtered.length ? String(start + 20) : null,
    totalCount: first ? filtered.length : 0,
    allCount: first ? all.length : 0,
    dayCounts: first ? [...days].map(([day, count]) => ({ day, count })) : [],
    cuisines: first && kind === "WISH" ? [...new Set(all.map(cuisineOf))] : [],
    publicCount: first && kind === "RECORD" ? all.filter((row) => visibilityOf(row) === "PUBLIC").length : 0,
    privateCount: first && kind === "RECORD" ? all.filter((row) => visibilityOf(row) === "PRIVATE").length : 0,
  };
}

/** 내 지도 핀(서버 MyPlaceService.pins): 고른 갈래의 지도 범위 안 곳입니다. 예시는 곳이 적어 묶지 않습니다. */
function minePins(body: Record<string, unknown>) {
  const scope = String(body.scope ?? "ALL");
  const rows = myCategories().filter((row) => scope === "ALL" || row.category === scope);
  const inBox = (row: MineRow, prefix: "" | "visible") => {
    const key = (name: string) => (prefix ? `visible${name[0].toUpperCase()}${name.slice(1)}` : name);
    const [south, west, north, east] = ["south", "west", "north", "east"].map(
      (name) => body[key(name)] as number | null,
    );
    return (
      south === null ||
      south === undefined ||
      (row.p.latitude >= south && row.p.latitude <= north! && row.p.longitude >= west! && row.p.longitude <= east!)
    );
  };
  const lats = rows.map((row) => row.p.latitude);
  const lngs = rows.map((row) => row.p.longitude);
  return {
    pins:
      body.south === null || body.south === undefined
        ? []
        : rows
            .filter((row) => inBox(row, ""))
            .map((row) => ({
              id: row.p.id,
              name: row.p.name,
              latitude: row.p.latitude,
              longitude: row.p.longitude,
              category: row.category,
              privateRecord: myRecordOf(row.p)?.visibility === "PRIVATE",
            })),
    clusters: [],
    visibleCount: body.visibleSouth === null ? 0 : rows.filter((row) => inBox(row, "visible")).length,
    bounds: rows.length
      ? { south: Math.min(...lats), west: Math.min(...lngs), north: Math.max(...lats), east: Math.max(...lngs) }
      : null,
  };
}

/** 내 장소 조회(서버 MyPlaceController /places/mine/**)의 예시 응답입니다. */
function respondMine(method: string, api: string, query: URLSearchParams, body: Record<string, unknown>): unknown {
  if (method === "GET" && api === "/places/mine/marks")
    return {
      liked: LIKES.map(([id]) => id),
      visited: VISITS.map(([id]) => id),
      disliked: DISLIKES.map(([id]) => id),
      recorded: mine().map((p) => p.id),
    };
  if (method === "GET" && api === "/places/mine/counts") {
    const cats = myCategories();
    return {
      wish: cats.filter((row) => row.category === "WISH").length,
      toRecord: cats.filter((row) => row.category === "VISITED").length,
      record: cats.filter((row) => row.category === "RECORD").length,
      disliked: DISLIKES.length,
      recent: 3,
    };
  }
  if (method === "GET" && api === "/places/mine/list") return mineList(query);
  if (method === "POST" && api === "/places/mine/pins") return minePins(body);
  if (method === "GET" && api === "/places/mine/record-days") {
    const from = Date.parse(query.get("from") ?? "");
    const to = Date.parse(query.get("to") ?? "");
    // 그날 대표 사진은 그날 가장 나중에 남긴 기록의 첫 사진입니다(서버 MyPlaceService.recordDays와 같은 규칙).
    const days = new Map<string, { count: number; at: string; photo: string | null }>();
    mine()
      .map((p) => myRecordOf(p)!)
      .filter((record) => Date.parse(record.recordedAt) >= from && Date.parse(record.recordedAt) < to)
      .forEach((record) => {
        const key = localDayKey(record.recordedAt)!;
        const day = days.get(key);
        const isLater = !day || record.recordedAt > day.at;
        days.set(key, {
          count: (day?.count ?? 0) + 1,
          at: isLater ? record.recordedAt : day.at,
          photo: isLater ? (record.photos[0] ?? null) : day.photo,
        });
      });
    return [...days].sort().map(([day, { count, photo }]) => ({ day, count, photo }));
  }
  if (method === "POST" && api === "/places/mine/providers/lookup") {
    const ids = (body.providerPlaceIds as string[]) ?? [];
    const cats = myCategories();
    return PLACES.filter((p) => ids.includes(p.providerPlaceId)).map((p) => ({
      providerPlaceId: p.providerPlaceId,
      category: cats.find((row) => row.p.id === p.id)?.category ?? null,
      place: summaryOf(p, { withMine: true }),
    }));
  }
  return undefined;
}

/** 내 구독(최근에 구독한 것부터, 서버 구독 ID 묶음과 같은 순서)과 그 맛객 ID입니다. ?empty=subscriptions·?empty=1이면 없습니다. */
const subscriptionsNewestFirst = () =>
  params.get("empty")
    ? []
    : [...SUBSCRIPTIONS].sort((left, right) => Date.parse(right.startAt) - Date.parse(left.startAt));
const subscribedTasterIds = () => subscriptionsNewestFirst().map((subscription) => subscription.targetAccountId);
/** 무료 구독 자리 둘(서버 SubscriptionSlot): 지금 무료로 구독 중인 맛객과 "끝나면 무료로 이어 가기"로 둔 맛객입니다. */
function freeSlots() {
  const mine = subscriptionsNewestFirst();
  const slot = (subscription?: (typeof SUBSCRIPTIONS)[number]) =>
    subscription
      ? {
          subscriptionId: subscription.subscriptionId,
          targetAccountId: subscription.targetAccountId,
          targetNickname: subscription.targetNickname,
        }
      : null;
  return {
    free: slot(mine.find((subscription) => subscription.subscriptionType === "FREE")),
    freeAfterEnd: slot(mine.find((subscription) => subscription.freeAfterEnd)),
  };
}

/** 스토리에서 본 기록(장소:맛객)입니다. 서버 story_seen_records처럼 POST /places/stories/seen이 더하고 새로 고치면 사라집니다. */
const STORY_SEEN = new Set<string>();

/**
 * 피드 스토리 줄 한 묶음입니다(서버 PlaceBrowseService.stories와 같은 규칙): 구독한 맛객 모두를 안 본 새 기록(14일 안, 최근 30개 중)이
 * 있는 맛객 먼저 → 넘겨 볼 기록 중 가장 최근 것이 최근인 순 → 넘겨 볼 기록이 많은 순 → 최근에 구독한 순으로 20명씩. 넘겨 볼 기록은 안
 * 본 새 기록(오래된 것부터 10개) 또는 최근 3개(최신부터)입니다. cursor는 몇 번째부터인지입니다.
 */
function storyPage(query: URLSearchParams) {
  const since = Date.parse(ago(14));
  const groups = subscribedTasterIds()
    .map((tasterId, order) => {
      const recent = publicRecords([tasterId]).slice(0, 30);
      const unseen = recent.filter(({ place, time }) => time >= since && !STORY_SEEN.has(`${place.id}:${tasterId}`));
      const shown = unseen.length ? [...unseen].reverse().slice(0, 10) : recent.slice(0, 3);
      return { tasterId, order, unseenCount: unseen.length, shown, latest: Math.max(0, ...shown.map((r) => r.time)) };
    })
    .sort(
      (left, right) =>
        Number(right.unseenCount > 0) - Number(left.unseenCount > 0) ||
        right.latest - left.latest ||
        right.shown.length - left.shown.length ||
        left.order - right.order,
    );
  const start = Number(query.get("cursor") ?? 0) || 0;
  return {
    items: groups.slice(start, start + 20).map((group) => ({
      tasterId: group.tasterId,
      unseenCount: group.unseenCount,
      records: group.shown.map(cardOf),
    })),
    nextCursor: start + 20 < groups.length ? String(start + 20) : null,
  };
}

/**
 * 화면별로 나눠 받는 장소 조회의 예시 응답입니다(서버 PlaceBrowseService·PlaceDiscoverService와 같은 규칙, 목록은 목록 줄 모양).
 * 조회만 하는 POST(READ_ONLY_POSTS: 발견 목록·핀·수, 내 지도 핀, 카카오 가게가 맛다공에 있는지, 맛객 탭 둘러보기)도 여기서 답합니다.
 */
function respondBrowse(method: string, api: string, query: URLSearchParams, body: Record<string, unknown>): unknown {
  if (method === "POST" && api === "/places/discover") return discoverList(body);
  if (method === "POST" && api === "/places/discover/pins") return discoverPinsOf(body);
  if (method === "POST" && api === "/places/discover/count")
    return { totalCount: discoverList({ ...body, cursor: null, placeId: null }).totalCount };
  const mineApi = respondMine(method, api, query, body);
  if (mineApi !== undefined) return mineApi;
  const pinsMatch = api.match(/^\/places\/tasters\/(.+)\/pins$/);
  if (method === "GET" && pinsMatch) return tasterPins(decodeURIComponent(pinsMatch[1]), query, ME);
  const tasterMatch = api.match(/^\/places\/tasters\/(.+)$/);
  if (method === "GET" && tasterMatch) return tasterPlaces(decodeURIComponent(tasterMatch[1]), query);
  if (method === "GET" && api === "/places/feed") {
    // 서버처럼 한 묶음 10개, 구독 갈래는 서버가 아는 구독 맛객만(화면은 갈래와 cursor만 보냄).
    const all = publicRecords(query.get("scope") === "SUBSCRIBED" ? subscribedTasterIds() : undefined);
    const start = Number(query.get("cursor") ?? 0) || 0;
    return {
      items: all.slice(start, start + 10).map(cardOf),
      nextCursor: start + 10 < all.length ? String(start + 10) : null,
    };
  }
  if (method === "GET" && api === "/places/stories") return storyPage(query);
  if (method === "POST" && api === "/tasters/browse") return browseTasters(body);
  return undefined;
}

/** 조회만 하는 POST(발견 목록·핀·수, 내 지도 핀, 카카오 가게가 맛다공에 있는지, 맛객 탭 둘러보기)입니다. 저장 실패(?fail=save)에서도 실패시키지 않습니다. */
const READ_ONLY_POSTS = [
  "/places/discover",
  "/places/discover/pins",
  "/places/discover/count",
  "/places/mine/pins",
  "/places/mine/providers/lookup",
  "/tasters/browse",
];

/** ?fail= 값(save 말고는 받기 실패 한 가지씩: plans · mylist · more · stores · pins)입니다. */
const FAIL = params.get("fail");
/** 받기 실패 응답입니다(안내 글은 화면이 정한 기본 문구가 보이도록 서버 글 없이 503만). */
const LOAD_FAILURE = () => new Response("{}", { status: 503 });

/** 주소(메서드 포함)에 맞는 예시 응답입니다. undefined면 본문 없는 204로 답합니다. */
function respond(method: string, path: string, query: URLSearchParams, body: Record<string, unknown> = {}): unknown {
  const shouldFail = params.get("fail") === "save" && method !== "GET";
  // 사용자가 누르는 저장(기록·프로필·구독·신고·제보·하트·다녀온 곳·별로였어요·공개 범위·기록 지우기)을 모두 실패시킵니다.
  // 앱이 스스로 부르는 것은 빼습니다: 시작할 때의 프로필 확인(POST /users/me/profile, 실패하면 앱이 처음부터 멈춤)과
  // 상세를 열 때 남기는 최근 본 곳(POST /places/recent), 스토리를 볼 때 남기는 본 기록(POST /places/stories/seen).
  const isAutomatic =
    (method === "POST" && path.endsWith("/users/me/profile")) ||
    path.endsWith("/places/recent") ||
    path.endsWith("/places/stories/seen") ||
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
  // 받기 실패 확인용(?fail=mylist · more · pins): 화면이 "없어요"가 아니라 실패 안내 + "다시 불러오기"를 그리는지 봅니다.
  if (FAIL === "mylist" && api === "/places/mine/list") throw LOAD_FAILURE();
  if (FAIL === "more" && (query.get("cursor") || typeof body.cursor === "string")) throw LOAD_FAILURE();
  if (FAIL === "pins" && /^\/places\/tasters\/.+\/pins$/.test(api)) throw LOAD_FAILURE();
  // ?empty=1: 목록이 모두 빈 계정(빈 화면 안내·빈 목록 모양 확인용, 2026-12-04)
  if (method === "GET" && params.get("empty") === "1") {
    if (api === "/notifications") return notificationFeed([], query);
    if (api === "/notifications/unread-count") return { unreadCount: 0 };
    if (api === "/subscriptions/subscribers") return incomingPage([], query);
    if (/^\/places\/tasters\/.+\/pins$/.test(api)) return { pins: [], clusters: [], totalCount: 0, bounds: null };
    if (api.startsWith("/places/tasters/")) return { items: [], nextCursor: null };
    if (["/tasters", "/places/mine/record-days"].includes(api)) return [];
    if (api === "/places/mine/marks") return { liked: [], visited: [], disliked: [], recorded: [] };
    if (api === "/places/mine/counts") return { wish: 0, toRecord: 0, record: 0, disliked: 0, recent: 0 };
    if (api === "/places/mine/list")
      return {
        items: [],
        nextCursor: null,
        totalCount: 0,
        allCount: 0,
        dayCounts: [],
        cuisines: [],
        publicCount: 0,
        privateCount: 0,
      };
  }
  if (params.get("empty") === "1") {
    if (api === "/places/discover") return { items: [], nextCursor: null, totalCount: 0 };
    if (api === "/places/discover/pins") return { pins: [], clusters: [] };
    if (api === "/places/discover/count") return { totalCount: 0 };
    if (api === "/places/mine/pins") return { pins: [], clusters: [], visibleCount: 0, bounds: null };
    if (api === "/places/mine/providers/lookup") return [];
    if (api === "/places/feed" || api === "/places/stories") return { items: [], nextCursor: null };
    if (api === "/tasters/browse")
      return { items: [], nextCursor: null, totalCount: 0, hasTravelers: false, featured: null };
  }
  // 스토리 뷰어가 띄운 기록을 본 기록으로 남깁니다(서버처럼 본문 없는 204).
  if (method === "POST" && api === "/places/stories/seen") {
    STORY_SEEN.add(`${String(body.placeId)}:${String(body.tasterId)}`);
    return undefined;
  }
  const browsed = respondBrowse(method, api, query, body);
  if (browsed !== undefined) return browsed;
  // 내 구독 목록(GET /subscriptions?type=&cursor=)과 구독 ID 묶음(GET /subscriptions/marks). ?empty=subscriptions(구독한 맛객만 없는
  // 계정, 피드 첫 사용 07-04 — 아래 "이런 맛객은 어때요?" 추천 맛객은 그대로 보임)와 ?empty=1이면 비어 있습니다.
  if (method === "GET" && api === "/subscriptions") {
    const type = query.get("type");
    const items = subscriptionsNewestFirst().filter((subscription) => !type || subscription.subscriptionType === type);
    return { items, nextCursor: null };
  }
  if (method === "GET" && api === "/subscriptions/marks") {
    const mine = subscriptionsNewestFirst();
    return { tasterIds: mine.map((subscription) => subscription.targetAccountId), ...freeSlots() };
  }
  // 맛객 한 명에 대한 내 구독(SubscriptionController.ofTaster): 맛객 프로필의 구독 상태 줄·관리 시트, 구독을 바꾼 뒤 다시 묻기.
  const ofTaster = api.match(/^\/subscriptions\/tasters\/([^/]+)$/);
  if (method === "GET" && ofTaster) {
    const tasterId = decodeURIComponent(ofTaster[1]);
    const subscription = subscriptionsNewestFirst().find((item) => item.targetAccountId === tasterId) ?? null;
    return { subscription, ...freeSlots() } satisfies TasterSubscription;
  }
  if (method === "GET") {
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
    if (api === "/tasters") return tastersByIds(query);
    const tasterProfile = api.match(/^\/tasters\/([^/]+)$/);
    if (tasterProfile) {
      const tasterId = decodeURIComponent(tasterProfile[1]);
      const found = tasterId === ME ? myTasterView() : tasterViews().find((taster) => taster.tasterId === tasterId);
      if (!found) throw new Response(JSON.stringify({ detail: "맛객 정보를 찾을 수 없어요." }), { status: 404 });
      return found;
    }
    // 서버처럼 고른 종류(?type=TAG|PLACE_INFO)의 제안만 돌려줍니다(TasteTagRequestService.mine).
    if (api === "/taste-tags/requests/mine") {
      return TAG_REQUESTS.filter((request) => request.requestType === query.get("type"));
    }
    if (api === "/subscriptions/subscribers") return incomingPage(INCOMING_ITEMS, query);
    if (api === "/notifications") return notificationFeed(NOTIFICATION_ITEMS, query);
    if (api === "/notifications/unread-count")
      return { unreadCount: NOTIFICATION_ITEMS.filter((item) => !item.readAt).length };
    if (api === "/notifications/settings") return { tasterNewPlace: true, newSubscriber: true, serviceNews: false };
    if (api === "/users/me/taster-reports") return [];
    // 설정의 차단한 맛객(BlockedTastersScreen): 두 명을 차단해 둔 모습입니다.
    if (api === "/users/me/blocked-tasters")
      return {
        items: TASTERS.slice(-2).map((taster, index) => ({
          tasterId: taster.tasterId,
          tasterName: taster.tasterName,
          avatar: taster.avatar || null,
          avatarVariant: taster.avatarVariant ?? 1,
          blockedAt: ago(index * 9 + 2),
        })),
        nextCursor: null,
      };
    if (api === "/users/me/moderation") return MODERATION;
    if (api.startsWith("/users/me/profile/nickname-availability")) return { available: true };
  }
  // 내 프로필은 GET이 없습니다: 앱을 열 때의 확인(POST, 없으면 만듦)과 저장(PUT)이 프로필을 돌려줍니다.
  if (api === "/users/me/profile" && (method === "POST" || method === "PUT")) return PROFILE;
  // 화면이 응답 본문을 쓰는 저장들입니다(본문 없는 204로 답하면 눌렀을 때 화면이 깨짐).
  if (api === "/users/me/profile/avatar" && method === "PUT") return { profileImgUrl: PROFILE.profileImgUrl };
  if (api === "/users/me/profile/covers" && method === "POST") return PROFILE.profileCoverUrls;
  if (api === "/places/records/visibility" && method === "PUT")
    return { changed: ((body.placeIds as string[] | undefined) ?? []).length };
  if (api === "/notifications/settings" && method === "PUT") return body;
  if (api === "/taste-tags/requests" && method === "POST")
    return {
      requestType: body.requestType,
      requestId: "r-new",
      tagName: body.name,
      tagGroup: body.tagGroup,
      status: "PENDING",
      reason: body.reason || null,
      reviewNote: null,
      requestedAt: new Date().toISOString(),
      reviewedAt: null,
    };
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
    return { ...PLACES[1], tasters: [saved, ...PLACES[1].tasters] };
  }
  if (api === "/places/wishes") return PLACES[1];
  // 빠른 저장(QuickDraftService.saveDraft): 맛다공 장소 ID를 돌려줍니다.
  if (api === "/places/drafts" && method === "POST") return { placeId: PLACES[1].id };
  // 가게 정보 제보(PlaceReportService): 캡처에서는 늘 새 제보로 받습니다.
  if (/^\/places\/[^/]+\/reports$/.test(api) && method === "POST") return { duplicate: false, memoUpdated: false };
  if (api === "/subscriptions" && method === "POST") return { replacedFreeNickname: null };
  return undefined;
}

// 앞 화면을 찍다 남은 쓰던 기록(화면이 내려갈 때 보관, record/useDraftBackup)이 다음 기록 화면에 "이어서 쓸까요?"로 뜨지 않게 지웁니다.
sessionStorage.removeItem("matdagong.register.form-draft");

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
      // ?fail=stores: 카카오 검색 실패(발견 "맛객 기록 없는 가게"의 실패 안내 확인용)
      if (FAIL === "stores") {
        setTimeout(() => callback([], services.Status.ERROR, { hasNextPage: false, totalCount: 0, nextPage() {} }));
        return;
      }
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
