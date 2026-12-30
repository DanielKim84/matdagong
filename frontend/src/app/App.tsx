/**
 * 로그인한 앱의 뿌리입니다. 서버 상태를 모아 useAppData()로 화면에 넘기고, 주소(#화면)에 맞는 화면과 하단 탭을 그립니다.
 * 상태 묶음은 같은 폴더의 훅(useCommunity, useMyPlaces, useDiscoverSearch …)이 맡습니다.
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { NotificationDialogProvider, useNotificationDialog } from "../components/NotificationDialog";
import TabBar, { tabForScreen } from "../components/TabBar";
import SubscriptionOfferSheet from "../screens/SubscriptionOfferSheet";
import { isKakaoOnlyPlaceId, kakaoPlaceForRoute } from "../screens/place/kakaoPlaceDetail";
import { getTaster, getTastersByIds } from "../services/community";
import { ApiError, isSessionExpiring } from "../services/http";
import {
  getPlace,
  getPlaceRecord,
  rememberRecentPlace,
  saveWishPlace as requestWishPlace,
  withFullRecord,
} from "../services/places";
import { MY_TASTER_ID, summaryOfPlace, type Place, type Taster } from "../models/place";
import { accountIdFromAccessToken } from "../utils/accessToken";
import { AppDataContext, RETRY_LATER_MESSAGE, type AppData, type AppNotice, type PlaceDetailStatus } from "./AppData";
import { authorIdsOf, enrichPlaces } from "./enrichPlaces";
import LikeChoiceSheet from "./LikeChoiceSheet";
import { notifyMyPlaceChanged } from "./myPlaceChanges";
import { placePreviewOf, rememberPlacePreviews } from "./placePreviews";
import { useRoute } from "./navigation";
import { useSubscriptionChanged } from "./subscriptionChanges";
import { recordActions } from "./recordActions";
import { preloadTabScreens, SCREEN_VIEWS } from "./screenViews";
import { useCommunity } from "./useCommunity";
import { usePublicInfo } from "./usePublicInfo";
import { useLikeChoice } from "./useLikeChoice";
import { useMyPlaces } from "./useMyPlaces";
import { useNotifications } from "./useNotifications";
import { useSignedInDeviceCheck } from "./useSignedInDeviceCheck";
import { useDiscoverSearch } from "./useDiscoverSearch";
import { useTasterProfiles } from "./useTasterProfiles";

type Props = { accessToken: string; displayName: string; loginProviders: string[]; onLogout: () => void };

export default function App(props: Props) {
  return (
    <NotificationDialogProvider>
      <AppContent {...props} />
    </NotificationDialogProvider>
  );
}

function AppContent({ accessToken, displayName, loginProviders, onLogout }: Props) {
  const { alert } = useNotificationDialog();
  const authenticatedAccountId = accountIdFromAccessToken(accessToken);
  const route = useRoute();
  const [subscriptionTarget, setSubscriptionTarget] = useState<Taster | null>(null);
  const [detail, setDetail] = useState<Place | null>(null);
  // 상세 요청의 상태는 지도 검색(useDiscoverSearch)과 따로 둡니다. 검색 목록에 없는 곳(공유 링크, 검색어가 걸린 상태)을 열면
  // 응답 전에 "찾을 수 없어요"가 잠깐 보이고, 네트워크 실패도 "없는 맛집"으로 보이던 것을 나눕니다(404만 없는 맛집).
  const [detailState, setDetailState] = useState<{ id: string; status: PlaceDetailStatus } | null>(null);
  const [detailRetryCount, setDetailRetryCount] = useState(0);

  // 첫 화면을 그린 뒤 하단 탭 화면들을 미리 받아, 탭을 처음 눌러도 빈 화면이 비치지 않게 합니다.
  useEffect(() => {
    const timer = window.setTimeout(preloadTabScreens, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const notify = useCallback(
    (notice: AppNotice) => {
      // 로그인 만료로 재로그인을 시작했다면 동시에 실패한 요청들의 오류 안내는 띄우지 않습니다.
      if (isSessionExpiring()) return;
      void alert({ title: notice.title, message: notice.message, tone: notice.kind, icon: notice.icon });
    },
    [alert],
  );
  const notifications = useNotifications(accessToken, route.screen, notify);
  useSignedInDeviceCheck(accessToken);
  // 화면에 보이는 맛객의 프로필만 받아 둡니다(작성자 얼굴·신뢰·취향 %, 구독 관리 목록 줄·피드 스토리 줄). 프로필을 바꾸면 커뮤니티 새로고침이 다시 받게
  // 하고(useCommunity onRefreshed), 구독을 바꾸면 그 맛객만 다시 받습니다(아래 useSubscriptionChanged).
  const fetchTasters = useCallback((ids: string[]) => getTastersByIds(accessToken, ids), [accessToken]);
  const tasterProfiles = useTasterProfiles(fetchTasters);
  const {
    invalidate: invalidateTasters,
    request: requestTasters,
    remember: rememberTasters,
    forget: forgetTaster,
  } = tasterProfiles;
  const community = useCommunity(accessToken, displayName, notify, invalidateTasters);
  const publicInfo = usePublicInfo();
  const { myProfile, refreshCommunity, subscriptionMarks } = community;
  const search = useDiscoverSearch();
  const myPlaces = useMyPlaces({ accessToken, notify });
  const myAccountId = myProfile?.accountId;
  /** 장소 응답의 작성자가 나인지 확인합니다. 프로필 응답 전에도 JWT subject로 알아봅니다. */
  const isMyTasterId = useCallback(
    (tasterId: string) => tasterId === MY_TASTER_ID || tasterId === authenticatedAccountId || tasterId === myAccountId,
    [authenticatedAccountId, myAccountId],
  );

  /**
   * 별로였어요·기록이 바뀌면 같은 맛집을 둔 맛객 신뢰 %가 달라지므로 받아 둔 맛객 프로필만 다시 받습니다. 다녀온 곳(가게에 들른 근거)은
   * 활동이 알려 준 바뀐 표시로 고칩니다(app/myPlaceChanges).
   */
  const refreshTasters = invalidateTasters;

  useEffect(() => {
    let active = true;
    const id = route.id;
    if (route.screen === "place" && id && !isKakaoOnlyPlaceId(id)) {
      setDetailState({ id, status: "loading" });
      getPlace(accessToken, id)
        .then((place) => {
          if (!active) return;
          setDetail(place);
          setDetailState({ id, status: "loaded" });
        })
        .catch((cause: unknown) => {
          if (!active) return;
          setDetailState({ id, status: cause instanceof ApiError && cause.status === 404 ? "missing" : "failed" });
        });
    }
    return () => {
      active = false;
    };
  }, [route.screen, route.id, accessToken, detailRetryCount]);
  // 맛다공에 없는 카카오 가게는 서버에 묻지 않으므로, 검색 결과를 잃었으면(새로고침 등) 없는 맛집입니다.
  const placeDetailStatus: PlaceDetailStatus = isKakaoOnlyPlaceId(route.id)
    ? "missing"
    : detailState?.id === route.id
      ? detailState.status
      : "loading";

  // 내 지도 검색에서 고른, 맛다공에 아직 없는 카카오 가게는 서버에 묻지 않고 검색 결과로 상세를 엽니다.
  const kakaoDetail = useMemo(
    () => (route.screen === "place" && isKakaoOnlyPlaceId(route.id) ? kakaoPlaceForRoute(route.id) : null),
    [route.screen, route.id],
  );
  // 화면에 넘길 장소 묶음은 입력이 바뀔 때만 다시 만듭니다(2026-12-22 점검 11번: 그릴 때마다 새 배열·함수가 되어 목록·지도가 다시
  // 그려지던 것). 받아 둔 맛객 프로필(tasterById)은 새 맛객을 받을 때만 바뀝니다.
  const activeDetail = kakaoDetail ?? detail;
  const views = useMemo(
    () =>
      enrichPlaces({
        detail: activeDetail,
        routeId: route.id,
        tasterById: tasterProfiles.tasterById,
        myProfile,
        displayName,
        isMyTasterId,
      }),
    [activeDetail, route.id, tasterProfiles.tasterById, myProfile, displayName, isMyTasterId],
  );

  // 상세의 기록 작성자, 나를 구독한 사람의 프로필을 받습니다(이미 받은 맛객은 다시 묻지 않음). 발견·피드·내 장소 목록·맛객 프로필처럼
  // 화면이 따로 받은 장소의 대표 맛객과 구독 관리 목록 줄·피드 스토리 줄의 구독한 맛객은 그 화면이 actions.requestTasters로 묻습니다.
  const visibleTasterIds = [
    ...authorIdsOf([detail], isMyTasterId),
    ...community.incomingSubscriptions.items.map((subscription) => subscription.subscriberAccountId),
  ];
  const visibleTasterKey = [...new Set(visibleTasterIds)].sort().join(",");
  useEffect(() => {
    if (visibleTasterKey) requestTasters(visibleTasterKey.split(","));
  }, [visibleTasterKey, requestTasters]);

  /** 맛객 한 명을 새로 받아 둡니다(맛객 프로필·구독 시트). 없거나 가려졌으면(404) null입니다. */
  const loadTaster = useCallback(
    async (tasterId: string) => {
      try {
        const taster = await getTaster(accessToken, tasterId);
        rememberTasters([taster]);
        return taster;
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 404) {
          forgetTaster(tasterId);
          return null;
        }
        throw cause;
      }
    },
    [accessToken, rememberTasters, forgetTaster],
  );

  // 구독을 바꾸면 그 맛객의 구독자 수가 달라지므로 그 맛객 프로필만 다시 받습니다(받아 둔 맛객 전체를 다시 받지 않음).
  useSubscriptionChanged(({ tasterId }) => {
    loadTaster(tasterId).catch(() => {
      // 구독자 수만 늦게 맞는 것이라 다음에 그 맛객을 받을 때 맞춰집니다.
    });
  });

  const hasActivePlace = !!views.activePlace;
  useEffect(() => {
    if (route.screen !== "place" || !hasActivePlace || isKakaoOnlyPlaceId(route.id)) return;
    // 본 곳만 서버에 남기고 목록은 다시 받지 않습니다. 최근 본 곳 목록·수는 그 화면(#recent)·나 탭을 열 때 받습니다.
    rememberRecentPlace(accessToken, route.id).catch(() => {
      // 장소 상세 화면은 열람 기록 저장 실패와 관계없이 계속 사용할 수 있습니다.
    });
  }, [route.screen, route.id, hasActivePlace, accessToken]);

  const likeChoice = useLikeChoice({
    accessToken,
    likedPlaceIds: myPlaces.likedPlaceIds,
    visitProofPlaceIds: myPlaces.visitProofPlaceIds,
    // 상세를 보고 있으면 그 장소, 아니면 최근에 목록에서 받은 줄(app/placePreviews)입니다.
    placeOf: (id) => (detail?.id === id ? detail : placePreviewOf(id)),
    isOwnRecord: (id) => myPlaces.recordedPlaceIds.includes(id),
    notify,
    onTrustChanged: refreshTasters,
  });

  const records = recordActions({
    accessToken,
    route,
    isHiddenByReports: !!myProfile?.hiddenByReports,
    notify,
    checkNotifications: notifications.checkNew,
    refreshTasters,
    retryPlaces: search.retry,
    setDetail,
  });

  /**
   * 카카오에서 고른 가게를 가볼 곳으로 저장하고 그 한 곳만 알립니다(하트 표시·열린 내 장소 목록·내 지도 핀, app/myPlaceChanges).
   * 내 기록이 있는 가게는 서버가 하트하지 않으므로 하트 표시도 바꾸지 않습니다.
   */
  async function saveWishPlace(result: KakaoPlaceResult): Promise<{ place: Place; isOwnRecord: boolean }> {
    const saved = await requestWishPlace(accessToken, result);
    rememberPlacePreviews([summaryOfPlace(saved, isMyTasterId)]);
    // 내 기록이 있는 가게는 서버가 하트를 넣지 않습니다(WishService). 하트가 들어가면 서버가 별로였던 곳 표시를 지우므로 화면도 같이 뺍니다.
    const isOwnRecord = saved.tasters.some((taster) => isMyTasterId(taster.tasterId));
    notifyMyPlaceChanged(saved.id, isOwnRecord ? {} : { liked: true, disliked: false });
    return { place: saved, isOwnRecord };
  }

  async function openSubscription(tasterId: string) {
    if (subscriptionMarks.tasterIds.includes(tasterId)) return;
    // 받아 둔 프로필에 없으면(맛객 탭 · 피드 추천에서 바로 누름) 그 맛객 한 명을 받아 시트를 엽니다.
    const target = tasterProfiles.tasterById.get(tasterId) ?? (await loadTaster(tasterId).catch(() => null));
    if (!target) {
      notify({ kind: "info", title: "맛객 정보를 확인할 수 없어요", message: RETRY_LATER_MESSAGE });
      return;
    }
    setSubscriptionTarget(target);
  }

  const appData: AppData = {
    accessToken,
    loginProviders,
    myProfile,
    nickname: myProfile?.nickname ?? displayName,
    likedPlaceIds: myPlaces.likedPlaceIds,
    visitedPlaceIds: myPlaces.visitedPlaceIds,
    dislikedPlaceIds: myPlaces.dislikedPlaceIds,
    recordedPlaceIds: myPlaces.recordedPlaceIds,
    visitProofPlaceIds: myPlaces.visitProofPlaceIds,
    activePlace: views.activePlace,
    subscriptionIds: subscriptionMarks.tasterIds,
    freeSubscription: subscriptionMarks.free,
    freeAfterEndSubscription: subscriptionMarks.freeAfterEnd,
    incomingSubscriptions: community.incomingSubscriptions,
    isIncomingLoadingMore: community.isIncomingLoadingMore,
    isIncomingMoreFailed: community.isIncomingMoreFailed,
    reportedTasterIds: community.reportedTasterIds,
    communityStatus: community.communityStatus,
    tasterById: tasterProfiles.tasterById,
    tasteTags: publicInfo.tasteTags,
    tagLimits: publicInfo.tagLimits,
    avoidRuleText: publicInfo.avoidRuleText,
    subscriptionPlans: publicInfo.subscriptionPlans,
    subscriptionPlansState: publicInfo.plansState,
    subscriptionTarget,
    notificationFeed: notifications.feed,
    isNotificationLoading: notifications.isLoading,
    isNotificationLoadingMore: notifications.isLoadingMore,
    isNotificationMoreFailed: notifications.isMoreFailed,
    notificationError: notifications.error,
    hasUnread: notifications.feed.unreadCount > 0,
    placeDetailStatus,
    query: search.query,
    setQuery: search.setQuery,
    discoverRound: search.round,
    isMyTasterId,
    actions: {
      retry: search.retry,
      retryPlaceDetail: () => setDetailRetryCount((count) => count + 1),
      loadPlaceRecord: async (placeId, tasterId) => {
        const record = await getPlaceRecord(accessToken, placeId, tasterId);
        setDetail((current) => (current ? withFullRecord(current, placeId, record) : current));
      },
      requestTasters,
      rememberTasters,
      loadTaster,
      notify,
      chooseLike: likeChoice.chooseLike,
      saveWishPlace,
      undoDislike: likeChoice.undoDislike,
      markDisliked: likeChoice.markDisliked,
      openSubscription: (tasterId) => void openSubscription(tasterId),
      closeSubscription: () => setSubscriptionTarget(null),
      subscribe: community.subscribe,
      refreshSubscriptionOf: community.refreshSubscriptionOf,
      endSubscription: community.endSubscription,
      resumeSubscription: community.resumeSubscription,
      upgradeToPaid: community.upgradeToPaid,
      reportTaster: community.reportTaster,
      setTasterBlocked: async (tasterId, blocked) => {
        await community.setTasterBlocked(tasterId, blocked);
        // 그 맛객의 기록이 빠지거나 돌아오므로 발견 목록·지도 핀을 다시 받습니다(피드·내 지도는 화면을 열 때 새로 받음).
        search.retry();
      },
      register: records.register,
      changeOwnRecordVisibility: records.changeOwnRecordVisibility,
      deleteOwnRecord: records.deleteOwnRecord,
      refreshCommunity,
      reloadPublicInfo: publicInfo.reload,
      refreshNotifications: notifications.refresh,
      loadMoreNotifications: notifications.loadMore,
      loadMoreIncomingSubscriptions: community.loadMoreIncoming,
      markNotificationRead: notifications.markRead,
      markAllNotificationsRead: notifications.markAllRead,
      deleteNotification: notifications.remove,
      deleteAllNotifications: notifications.removeAll,
      requestTag: community.requestTag,
      loadTagRequests: community.loadTagRequests,
      saveProfile: community.saveProfile,
      logout: onLogout,
    },
  };

  // 하단 탭은 발견·피드·내 지도·맛객·나 첫 화면에서만 보이고, 나머지 화면은 각자 상단 바의 뒤로 버튼을 씁니다.
  const activeTab = tabForScreen(route.screen);
  const ScreenView = SCREEN_VIEWS[route.screen];

  return (
    <AppDataContext.Provider value={appData}>
      <div className={`app-view ${activeTab ? "has-tabbar" : ""}`}>
        <div className="screen-content" key={route.screen}>
          {/* 화면 파일을 받는 동안(app/screenViews)은 잠깐 빈 화면입니다. */}
          <Suspense fallback={null}>
            <ScreenView routeId={route.id} />
          </Suspense>
        </div>
        {activeTab && <TabBar active={activeTab} />}
        {subscriptionTarget && <SubscriptionOfferSheet />}
        {likeChoice.prompt && (
          <LikeChoiceSheet
            hasVisitProof={myPlaces.visitProofPlaceIds.includes(likeChoice.prompt.placeId)}
            onChoose={likeChoice.choose}
            onClose={likeChoice.close}
          />
        )}
      </div>
    </AppDataContext.Provider>
  );
}
