/**
 * 로그인 없이 보기의 뿌리입니다(공유 링크로 처음 온 사람, main.tsx가 그림). 로그인한 앱과 같은 맛집 상세 · 맛객 프로필 화면을 그대로
 * 쓰도록 useAppData() 값을 읽기 전용으로 채우고, 로그인이 필요한 동작(하트 · 구독 · 신고 · 기록 등)과 두 화면 밖으로 가는 이동은 모두
 * 가입 안내 시트로 바꿉니다. 정한 범위는 docs/planned-features.md 2-5(2026-12-16)입니다.
 *
 * 서버는 로그인 없이 여는 공개 주소(/api/v1/public/**)만 부르며, 공개 기록만 받고 보는 사람 기준 값(하트 · 다녀온 곳 · 취향 % ·
 * 신뢰)은 오지 않습니다. 그래서 상세의 내 상태 알약과 프로필의 취향 · 신뢰 칸은 값이 없어 그려지지 않습니다.
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { GuestJoinSheet } from "../components/GuestJoin";
import { NotificationDialogProvider, useNotificationDialog } from "../components/NotificationDialog";
import { EMPTY_INCOMING_SUBSCRIPTIONS, EMPTY_NOTIFICATION_FEED } from "../models/community";
import type { Place } from "../models/place";
import { getPublicTasters } from "../services/community";
import { ApiError } from "../services/http";
import { getPublicPlace, getPublicPlaceRecord, withFullRecord } from "../services/places";
import { AppDataContext, type AppData, type AppNotice, type PlaceDetailStatus } from "./AppData";
import { authorIdsOf, enrichPlaces } from "./enrichPlaces";
import { useTasterProfiles } from "./useTasterProfiles";
import { usePublicInfo } from "./usePublicInfo";
import { GUEST_SCREENS, GuestContext, type GuestAccess } from "./guestAccess";
import { setNavigationGuard, useRoute } from "./navigation";
import { SCREEN_VIEWS } from "./screenViews";
import { beginSignIn, rememberReturnHash } from "./signIn";

/** 로그인이 필요한 동작을 부르면 결과 대신 이 오류로 끝냅니다(가입 안내 시트는 이미 열린 뒤). 화면은 따로 안내하지 않습니다. */
const JOIN_REQUIRED = "가입하면 쓸 수 있어요.";

/** 지금 보는 주소를 기억하고 공통 로그인으로 보냅니다. 가입을 마치면 completeSignIn이 이 주소로 돌려보냅니다. */
function startSignIn() {
  rememberReturnHash();
  void beginSignIn();
}

/** 둘러보기에는 내 기록이 없습니다. */
const isNobody = () => false;

export default function GuestApp() {
  return (
    <NotificationDialogProvider>
      <GuestContent />
    </NotificationDialogProvider>
  );
}

function GuestContent() {
  const { alert } = useNotificationDialog();
  const route = useRoute();
  const isAllowed = GUEST_SCREENS.includes(route.screen);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [detail, setDetail] = useState<{ id: string; status: PlaceDetailStatus; place: Place | null } | null>(null);
  const [detailRound, setDetailRound] = useState(0);
  /**
   * 공개 프로필로 받은 맛객(맛집 상세의 작성자 · 프로필 주인). 로그인한 앱과 같은 모음(app/useTasterProfiles)에 보이는 맛객만 공개 주소로
   * 물어 쌓습니다.
   */
  const tasterProfiles = useTasterProfiles(getPublicTasters);
  const { request: requestTasters, remember: rememberTasters } = tasterProfiles;
  /** 태그 사전·안내 문장(공통 정보). 맛객 프로필의 취향 태그를 분류별로 묶고(못 받으면 "기타" 한 묶음), 맛집 상세 안내에 씁니다. */
  const publicInfo = usePublicInfo();

  const openJoin = useCallback(() => setIsJoinOpen(true), []);
  const guest = useMemo<GuestAccess>(() => ({ openJoin }), [openJoin]);

  // 맛집 상세 · 맛객 프로필 밖으로 가는 이동(go)은 막고 가입 안내 시트를 엽니다. 맨 위 뒤로 버튼은 로고로 바뀌어 없습니다(TopBar).
  useEffect(() => {
    setNavigationGuard((screen) => {
      if (GUEST_SCREENS.includes(screen)) return true;
      setIsJoinOpen(true);
      return false;
    });
    return () => setNavigationGuard(null);
  }, []);

  // 주소창을 고치거나 브라우저 뒤로가기로 두 화면 밖 주소가 되면 로그인으로 보냅니다(그 화면들은 로그인한 앱에서만 그림).
  useEffect(() => {
    if (!isAllowed) startSignIn();
  }, [isAllowed]);

  useEffect(() => {
    if (route.screen !== "place" || !route.id) return;
    let active = true;
    const id = route.id;
    setDetail({ id, status: "loading", place: null });
    getPublicPlace(id)
      .then((place) => {
        if (!active) return;
        setDetail({ id, status: "loaded", place });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setDetail({
          id,
          status: cause instanceof ApiError && cause.status === 404 ? "missing" : "failed",
          place: null,
        });
      });
    return () => {
      active = false;
    };
  }, [route.screen, route.id, detailRound]);

  // 기록 작성자의 이름 · 사진 · 배경은 장소 응답에 없어 공개 프로필로 채웁니다(로그인한 앱과 같은 역할). 못 받으면 기본 캐릭터입니다.
  const authorKey = authorIdsOf([detail?.place], isNobody).sort().join(",");
  useEffect(() => {
    if (authorKey) requestTasters(authorKey.split(","));
  }, [authorKey, requestTasters]);

  /** 맛객 프로필 주인 한 명을 공개 주소로 받습니다(맛객 프로필 화면 actions.loadTaster). 없거나 가려졌으면 null입니다. */
  const loadTaster = useCallback(
    async (tasterId: string) => {
      const [taster] = await getPublicTasters([tasterId]);
      if (taster) rememberTasters([taster]);
      return taster ?? null;
    },
    [rememberTasters],
  );

  const notify = useCallback(
    (notice: AppNotice) => {
      void alert({ title: notice.title, message: notice.message, tone: notice.kind, icon: notice.icon });
    },
    [alert],
  );

  const placeDetailStatus: PlaceDetailStatus = detail?.id === route.id ? detail.status : "loading";
  // 내 기록 · 구독 · 하트가 없는 사람으로 로그인한 앱과 같은 합치기를 거칩니다(작성자 프로필 채우기).
  // 로그인한 앱(App)처럼 입력이 바뀔 때만 다시 합칩니다(2026-12-22 점검 11번).
  const detailPlace = detail?.place ?? null;
  const views = useMemo(
    () =>
      enrichPlaces({
        detail: detailPlace,
        routeId: route.id,
        tasterById: tasterProfiles.tasterById,
        myProfile: null,
        displayName: "",
        isMyTasterId: isNobody,
      }),
    [detailPlace, route.id, tasterProfiles.tasterById],
  );

  // 가입 안내 시트의 "<닉네임>을/를 구독할 수 있어요": 프로필은 그 맛객, 맛집 상세는 맨 앞 추천 맛객입니다.
  const featuredTasterName =
    route.screen === "profile"
      ? tasterProfiles.tasterById.get(route.id)?.tasterName
      : views.activePlace?.tasters[0]?.tasterName;

  const requireJoin = () => {
    setIsJoinOpen(true);
    return Promise.reject(new Error(JOIN_REQUIRED));
  };
  const askJoin = async () => {
    setIsJoinOpen(true);
  };

  const appData: AppData = {
    // 둘러보기는 토큰이 없어 빈 문자열입니다. 토큰을 받는 훅(useTasterPlaces)은 빈 값이면 공개 주소로 받습니다.
    accessToken: "",
    loginProviders: [],
    myProfile: null,
    nickname: "",
    likedPlaceIds: [],
    visitedPlaceIds: [],
    dislikedPlaceIds: [],
    recordedPlaceIds: [],
    visitProofPlaceIds: [],
    activePlace: views.activePlace,
    freeSubscription: null,
    freeAfterEndSubscription: null,
    subscriptionIds: [],
    incomingSubscriptions: EMPTY_INCOMING_SUBSCRIPTIONS,
    isIncomingLoadingMore: false,
    isIncomingMoreFailed: false,
    reportedTasterIds: [],
    communityStatus: "loaded",
    tasterById: tasterProfiles.tasterById,
    tasteTags: publicInfo.tasteTags,
    tagLimits: publicInfo.tagLimits,
    avoidRuleText: publicInfo.avoidRuleText,
    subscriptionPlans: publicInfo.subscriptionPlans,
    subscriptionPlansState: publicInfo.plansState,
    subscriptionTarget: null,
    notificationFeed: EMPTY_NOTIFICATION_FEED,
    isNotificationLoading: false,
    isNotificationLoadingMore: false,
    isNotificationMoreFailed: false,
    notificationError: "",
    hasUnread: false,
    placeDetailStatus,
    query: "",
    setQuery: () => undefined,
    discoverRound: 0,
    isMyTasterId: isNobody,
    actions: {
      retry: () => undefined,
      retryPlaceDetail: () => setDetailRound((round) => round + 1),
      loadPlaceRecord: async (placeId, tasterId) => {
        const record = await getPublicPlaceRecord(placeId, tasterId);
        setDetail((current) =>
          current?.place ? { ...current, place: withFullRecord(current.place, placeId, record) } : current,
        );
      },
      requestTasters,
      rememberTasters,
      loadTaster,
      notify,
      chooseLike: askJoin,
      undoDislike: askJoin,
      markDisliked: async () => {
        setIsJoinOpen(true);
        return false;
      },
      saveWishPlace: requireJoin,
      openSubscription: openJoin,
      closeSubscription: () => undefined,
      subscribe: requireJoin,
      refreshSubscriptionOf: requireJoin,
      endSubscription: async () => false,
      resumeSubscription: async () => false,
      upgradeToPaid: async () => false,
      reportTaster: askJoin,
      setTasterBlocked: askJoin,
      register: requireJoin,
      changeOwnRecordVisibility: askJoin,
      deleteOwnRecord: askJoin,
      refreshCommunity: async () => undefined,
      reloadPublicInfo: publicInfo.reload,
      refreshNotifications: async () => null,
      loadMoreNotifications: async () => undefined,
      loadMoreIncomingSubscriptions: async () => undefined,
      markNotificationRead: () => undefined,
      markAllNotificationsRead: () => undefined,
      deleteNotification: () => undefined,
      deleteAllNotifications: async () => undefined,
      requestTag: requireJoin,
      loadTagRequests: async () => [],
      saveProfile: askJoin,
      logout: () => undefined,
    },
  };

  if (!isAllowed) return null;
  const ScreenView = SCREEN_VIEWS[route.screen];
  return (
    <GuestContext.Provider value={guest}>
      <AppDataContext.Provider value={appData}>
        <div className="app-view is-guest">
          <div className="screen-content" key={route.screen}>
            {/* 화면 파일을 받는 동안(app/screenViews)은 잠깐 빈 화면입니다. */}
            <Suspense fallback={null}>
              <ScreenView routeId={route.id} />
            </Suspense>
          </div>
          {isJoinOpen && (
            <GuestJoinSheet tasterName={featuredTasterName} onJoin={startSignIn} onClose={() => setIsJoinOpen(false)} />
          )}
        </div>
      </AppDataContext.Provider>
    </GuestContext.Provider>
  );
}
