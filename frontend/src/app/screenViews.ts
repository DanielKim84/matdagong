import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { Screen } from "../models/place";

/**
 * 화면 코드를 화면마다 따로 받습니다(code splitting, 2026-12-22). 첫 파일에는 앱 뼈대만 두고, 화면은 처음 열 때 그 화면 파일만 받아
 * 휴대폰 데이터로 처음 열 때 첫 화면이 빨리 뜹니다. 한 번 받은 화면은 다시 받지 않습니다.
 * 받는 동안은 App·GuestApp의 Suspense가 빈 화면을 잠깐 보여 주고, 새 버전 배포로 옛 파일이 사라져 받지 못하면 main.tsx가 새로 고칩니다.
 */
const load = {
  discover: () => import("../screens/discover/DiscoverScreen"),
  myMap: () => import("../screens/mymap/MyMapScreen"),
  feed: () => import("../screens/feed/FeedScreen"),
  tasters: () => import("../screens/tasters/TastersScreen"),
  me: () => import("../screens/me/MeScreen"),
};

const DiscoverScreen = lazy(load.discover);
const TastersScreen = lazy(load.tasters);

/** 주소(#화면)별로 그릴 화면입니다. 내 맛집 모음(saved)은 CollectionsScreen이 주소의 갈래를 보고 나눠 그립니다. */
export const SCREEN_VIEWS: Record<Screen, LazyExoticComponent<ComponentType<{ routeId: string }>>> = {
  home: DiscoverScreen,
  map: DiscoverScreen,
  mymap: lazy(load.myMap),
  feed: lazy(load.feed),
  register: lazy(() => import("../screens/record/RecordScreen")),
  place: lazy(() => import("../screens/place/PlaceDetailScreen")),
  profile: lazy(() => import("../screens/tasters/TasterProfileScreen")),
  tasters: TastersScreen,
  "taster-recommendations": TastersScreen,
  subscriptions: lazy(() => import("../screens/tasters/SubscriptionsManageScreen")),
  my: lazy(load.me),
  diary: lazy(() => import("../screens/me/DiaryScreen")),
  wallet: lazy(() => import("../screens/me/WalletScreen")),
  drafts: lazy(() => import("../screens/me/QuickDraftsScreen")),
  disliked: lazy(() => import("../screens/me/DislikedPlacesScreen")),
  blocked: lazy(() => import("../screens/me/BlockedTastersScreen")),
  notifications: lazy(() => import("../screens/feed/NotificationsScreen")),
  settings: lazy(() => import("../screens/me/AccountSettingsScreen")),
  policy: lazy(() => import("../screens/me/PolicyScreen")),
  intro: lazy(() => import("../screens/onboarding/OnboardingScreen")),
  "profile-edit": lazy(() => import("./ProfileEditRoute")),
  saved: lazy(() => import("../screens/me/CollectionsScreen")),
  recent: lazy(() => import("../screens/me/RecentScreen")),
};

/**
 * 하단 탭 다섯 화면(발견·피드·내 지도·맛객·나)을 미리 받아 둡니다. 첫 화면을 그린 뒤 한가할 때 App이 부르고, 탭을 처음 눌러도 빈 화면이
 * 비치지 않게 합니다. 받지 못해도(연결 끊김) 그 탭을 누를 때 다시 받으므로 실패는 넘깁니다.
 */
export function preloadTabScreens(): void {
  for (const loadScreen of Object.values(load)) loadScreen().catch(() => undefined);
}
