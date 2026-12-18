/**
 * 로그인한 앱의 뿌리입니다. 서버 상태를 모아 useAppData()로 화면에 넘기고, 주소(#화면)에 맞는 화면과 하단 탭을 그립니다.
 * 상태 묶음은 같은 폴더의 훅(useCommunity, useMyPlaces, usePlaceSearch …)이 맡습니다.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { NotificationDialogProvider, useNotificationDialog } from "../components/NotificationDialog";
import TabBar, { tabForScreen } from "../components/TabBar";
import SubscriptionOfferSheet from "../screens/SubscriptionOfferSheet";
import { isKakaoOnlyPlaceId, kakaoPlaceForRoute } from "../screens/place/kakaoPlaceDetail";
import { ApiError, isSessionExpiring } from "../services/http";
import {
  getPlace,
  getPlaceRecord,
  getVisitedPlaces,
  rememberRecentPlace,
  saveWishPlace as requestWishPlace,
  withFullRecord,
} from "../services/places";
import { MY_TASTER_ID, type Place, type Taster } from "../models/place";
import { accountIdFromAccessToken } from "../utils/accessToken";
import {
  AppDataContext,
  RETRY_LATER_MESSAGE,
  type AppData,
  type AppNotice,
  NOTICE_TONES,
  type PlaceDetailStatus,
} from "./AppData";
import { enrichPlaces } from "./enrichPlaces";
import LikeChoiceSheet from "./LikeChoiceSheet";
import { useRoute } from "./navigation";
import { recordActions } from "./recordActions";
import { SCREEN_VIEWS } from "./screenViews";
import { useCommunity } from "./useCommunity";
import { usePublicInfo } from "./usePublicInfo";
import { useLikeChoice } from "./useLikeChoice";
import { useMyPlaces } from "./useMyPlaces";
import { useNotifications } from "./useNotifications";
import { useSignedInDeviceCheck } from "./useSignedInDeviceCheck";
import { usePlaceSearch } from "./usePlaceSearch";
import { useTasterStats } from "./useTasterStats";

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
  // 상세 요청의 상태는 지도 검색(usePlaceSearch)과 따로 둡니다. 검색 목록에 없는 곳(공유 링크, 검색어가 걸린 상태)을 열면
  // 응답 전에 "찾을 수 없어요"가 잠깐 보이고, 네트워크 실패도 "없는 맛집"으로 보이던 것을 나눕니다(404만 없는 맛집).
  const [detailState, setDetailState] = useState<{ id: string; status: PlaceDetailStatus } | null>(null);
  const [detailRetryCount, setDetailRetryCount] = useState(0);

  const notify = useCallback(
    (notice: AppNotice) => {
      // 로그인 만료로 재로그인을 시작했다면 동시에 실패한 요청들의 오류 안내는 띄우지 않습니다.
      if (isSessionExpiring()) return;
      void alert({ title: notice.title, message: notice.message, tone: NOTICE_TONES[notice.kind], icon: notice.icon });
    },
    [alert],
  );
  const notifications = useNotifications(accessToken, route.screen, notify);
  useSignedInDeviceCheck(accessToken);
  const community = useCommunity(accessToken, displayName, notify);
  const publicInfo = usePublicInfo();
  const { myProfile, refreshCommunity, reloadTasters } = community;
  const search = usePlaceSearch(accessToken, route.screen, myProfile?.excludedTags.join(",") ?? "");
  const { setPlaces } = search;
  const myPlaces = useMyPlaces({ accessToken, screen: route.screen, notify, refreshCommunity });
  const tasterStats = useTasterStats(accessToken, route.screen);
  const publicTasterIds = useMemo(() => new Set(tasterStats.stats.keys()), [tasterStats.stats]);
  const { setMyPlaceRecords, setLikedPlaceIds, setDislikedPlaceIds, applyMarks } = myPlaces;
  /** 장소 응답의 작성자가 나인지 확인합니다. 프로필 응답 전에도 JWT subject로 알아봅니다. */
  const isMyTasterId = (tasterId: string) =>
    tasterId === MY_TASTER_ID || tasterId === authenticatedAccountId || tasterId === myProfile?.accountId;

  /**
   * 하트·기록이 바뀌면 같은 맛집을 둔 맛객 신뢰 %와 다녀온 곳(가게에 들른 근거)이 달라지므로 그 둘만 다시 받습니다.
   * 실패해도 다음 새로고침에 맞춰집니다.
   */
  const refreshTasters = useCallback(() => {
    reloadTasters();
    getVisitedPlaces(accessToken)
      .then((visited) => applyMarks("visited", visited))
      .catch(() => {});
  }, [accessToken, reloadTasters, applyMarks]);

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
  const views = enrichPlaces({
    places: search.places,
    markedPlaces: myPlaces.markedPlaces,
    myPlaceRecords: myPlaces.myPlaceRecords,
    recentPlaces: myPlaces.recentPlaces,
    detail: kakaoDetail ?? detail,
    routeId: route.id,
    communityTasters: community.communityTasters,
    subscriptions: community.subscriptions,
    incomingSubscriptions: community.incomingSubscriptions.items,
    myProfile,
    displayName,
    query: search.query,
    isMyTasterId,
    publicTasterIds,
  });

  const hasActivePlace = !!views.activePlace;
  useEffect(() => {
    if (route.screen !== "place" || !hasActivePlace || isKakaoOnlyPlaceId(route.id)) return;
    // 본 곳만 서버에 남기고 목록은 다시 받지 않습니다. 최근 본 곳 목록은 그 화면(#recent)이나 나 탭에 들어갈 때
    // useMyPlaces가 내 요약과 함께 다시 읽습니다(MY_SUMMARY_SCREENS). 상세를 열 때마다 최대 30곳을 다시 받지 않기 위해서입니다.
    rememberRecentPlace(accessToken, route.id).catch(() => {
      // 장소 상세 화면은 열람 기록 저장 실패와 관계없이 계속 사용할 수 있습니다.
    });
  }, [route.screen, route.id, hasActivePlace, accessToken]);

  const likeChoice = useLikeChoice({
    accessToken,
    likedPlaceIds: myPlaces.likedPlaceIds,
    visitProofPlaceIds: myPlaces.visitProofPlaceIds,
    setLikedPlaceIds,
    setDislikedPlaceIds,
    placeOf: (id) =>
      [...views.places, ...views.markedPlaces, ...views.recentPlaces, ...views.myRecords, detail].find(
        (place) => place?.id === id,
      ) ?? undefined,
    isOwnRecord: (id) =>
      myPlaces.myPlaceRecords.some(
        (place) => place.id === id && place.tasters.some((taster) => isMyTasterId(taster.tasterId)),
      ),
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
    setPlaces,
    setDetail,
    setMyPlaceRecords,
    setLikedPlaceIds,
    setDislikedPlaceIds,
  });

  /**
   * 카카오에서 고른 가게를 가볼 곳으로 저장하고, 지도 목록과 하트 상태에 바로 넣습니다.
   * 내 기록이 있는 가게는 서버가 하트하지 않으므로 하트 목록에도 넣지 않습니다.
   */
  async function saveWishPlace(result: KakaoPlaceResult): Promise<{ place: Place; isOwnRecord: boolean }> {
    const saved = await requestWishPlace(accessToken, result);
    setPlaces((list) => [...list.filter((place) => place.id !== saved.id), saved]);
    // 내 기록이 있는 가게는 서버가 하트를 넣지 않습니다(WishService). 하트가 들어가면 서버가 별로였던 곳 표시를 지우므로 화면도 같이 뺍니다.
    const isOwnRecord = saved.tasters.some((taster) => isMyTasterId(taster.tasterId));
    if (!isOwnRecord) {
      setLikedPlaceIds((ids) => (ids.includes(saved.id) ? ids : [...ids, saved.id]));
      setDislikedPlaceIds((ids) => ids.filter((id) => id !== saved.id));
    }
    return { place: saved, isOwnRecord };
  }

  function openSubscription(tasterId: string) {
    // 화면에 보이는 맛객은 장소 기록과 커뮤니티 API 응답을 합친 목록에서 찾습니다.
    // API 응답보다 장소 목록이 먼저 도착해도, 장소 기록으로 이미 알게 된 맛객의 구독을 막지 않습니다.
    const target = views.tasters.find((taster) => taster.tasterId === tasterId);
    if (!target) {
      notify({ kind: "info", title: "맛객 정보를 확인할 수 없어요", message: RETRY_LATER_MESSAGE });
      return;
    }
    if (views.subscriptionIds.includes(tasterId)) return;
    setSubscriptionTarget(target);
  }

  const appData: AppData = {
    accessToken,
    loginProviders,
    myProfile,
    nickname: myProfile?.nickname ?? displayName,
    places: views.places,
    markedPlaces: views.markedPlaces,
    preparePlaces: views.preparePlaces,
    privatePlaces: views.privatePlaces,
    myRecords: views.myRecords,
    recentPlaces: views.recentPlaces,
    recentViewedAt: myPlaces.recentViewedAt,
    likedPlaceIds: myPlaces.likedPlaceIds,
    visitedPlaceIds: myPlaces.visitedPlaceIds,
    dislikedPlaceIds: myPlaces.dislikedPlaceIds,
    markedAt: myPlaces.markedAt,
    visitProofPlaceIds: myPlaces.visitProofPlaceIds,
    activePlace: views.activePlace,
    editablePlace: views.editablePlace,
    subscriptions: community.subscriptions,
    subscriptionIds: views.subscriptionIds,
    currentFreeSubscription: community.subscriptions.find((subscription) => subscription.subscriptionType === "FREE"),
    incomingSubscriptions: community.incomingSubscriptions,
    isIncomingLoadingMore: community.isIncomingLoadingMore,
    reportedTasterIds: community.reportedTasterIds,
    communityStatus: community.communityStatus,
    tasters: views.tasters,
    browseTasters: views.browseTasters,
    tasterById: views.tasterById,
    tasterStats: tasterStats.stats,
    tasterStatsStatus: tasterStats.status,
    recommendedTasters: views.recommendedTasters,
    tasteTags: publicInfo.tasteTags,
    tagLimits: publicInfo.tagLimits,
    avoidRuleText: publicInfo.avoidRuleText,
    subscriptionPlans: publicInfo.subscriptionPlans,
    subscriptionTarget,
    notificationFeed: notifications.feed,
    isNotificationLoading: notifications.isLoading,
    isNotificationLoadingMore: notifications.isLoadingMore,
    notificationError: notifications.error,
    hasUnread: notifications.feed.unreadCount > 0,
    myPlacesStatus: myPlaces.status,
    isLoading: search.isLoading,
    error: search.error,
    placeDetailStatus,
    query: search.query,
    placesQuery: search.placesQuery,
    setQuery: search.setQuery,
    setSearchArea: search.setArea,
    isMyTasterId,
    photoFor: views.photoFor,
    actions: {
      retry: search.retry,
      retryPlaceDetail: () => setDetailRetryCount((count) => count + 1),
      loadPlaceRecord: async (placeId, tasterId) => {
        const record = await getPlaceRecord(accessToken, placeId, tasterId);
        setDetail((current) => (current ? withFullRecord(current, placeId, record) : current));
      },
      reloadMyPlaces: myPlaces.reload,
      reloadTasterStats: tasterStats.reload,
      notify,
      chooseLike: likeChoice.chooseLike,
      saveWishPlace,
      undoDislike: likeChoice.undoDislike,
      markDisliked: likeChoice.markDisliked,
      openSubscription,
      closeSubscription: () => setSubscriptionTarget(null),
      subscribe: community.subscribe,
      reloadSubscriptions: community.reloadSubscriptions,
      endSubscription: community.endSubscription,
      resumeSubscription: community.resumeSubscription,
      upgradeToPaid: community.upgradeToPaid,
      reportTaster: community.reportTaster,
      register: records.register,
      changeOwnRecordVisibility: records.changeOwnRecordVisibility,
      deleteOwnRecord: records.deleteOwnRecord,
      refreshCommunity,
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
          <ScreenView routeId={route.id} />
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
