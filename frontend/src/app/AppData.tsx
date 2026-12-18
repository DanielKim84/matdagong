/** 화면들이 useAppData()로 꺼내 쓰는 앱 데이터·동작의 자료형과 Context, 앱 공통 안내 자료형입니다. */
import { createContext, useContext } from "react";
import type {
  ActiveSubscription,
  IncomingSubscriptions,
  MyProfile,
  NotificationFeed,
  ProfileChanges,
  SubscribeResult,
  TagRequest,
  TagRequestInput,
  TasteTag,
  TasterReportReason,
  UserNotification,
  SubscriptionPlan,
} from "../models/community";
import type { IconName } from "../components/Icon";
import type { NewPlace, Place, RecordVisibility, Taster } from "../models/place";
import type { TagLimits } from "../models/tasteTags";
import type { MapArea } from "../services/places";
import type { MarkedAt, MyPlacesStatus } from "./useMyPlaces";
import type { TasterStatsMap, TasterStatsStatus } from "./useTasterStats";

/** 안내창 종류입니다. 확인창 tone으로 같은 이름 그대로 띄웁니다(실패는 느낌표, 안내는 i, 끝남은 체크). icon으로 뜻에 맞는 아이콘을 고릅니다. */
type NoticeKind = "info" | "success" | "error";
/** 맛집 상세 요청 상태: 불러오는 중 · 받음 · 없는 맛집(404, 지웠거나 볼 수 없음) · 그 밖의 실패 */
export type PlaceDetailStatus = "loading" | "loaded" | "missing" | "failed";
/** 커뮤니티 정보(내 프로필·맛객·구독) 처음 불러오기 상태: 불러오는 중 · 받음 · 실패. 한 번 받은 뒤의 새로고침 실패는 받음 그대로입니다(useCommunity). */
export type CommunityStatus = "loading" | "loaded" | "failed";

export type AppNotice = { kind: NoticeKind; title: string; message: string; icon?: IconName };
/** 알림 종류를 알림창(components/NotificationDialog) 색으로 바꿉니다. 로그인한 앱과 둘러보기(app/GuestApp)가 같이 씁니다. */
export const NOTICE_TONES = { info: "info", success: "success", error: "error" } as const satisfies Record<
  NoticeKind,
  string
>;

/** 서버가 이유를 알려 주지 않은 실패 안내의 기본 문구입니다. 정의는 utils/errorMessage 한 곳이고, 화면이 앱 데이터와 함께 꺼내 쓰도록 여기서도 내보냅니다. */
export { RETRY_LATER_MESSAGE } from "../utils/errorMessage";

/**
 * 화면들이 함께 쓰는 앱 데이터와 동작입니다. App이 서버에서 불러온 상태를 모아 넘기고,
 * 각 화면은 props를 늘리지 않고 useAppData()로 필요한 것만 꺼내 씁니다.
 */
export type AppData = {
  accessToken: string;
  /** 로그인에 쓴 소셜 제공자 코드(KAKAO, NAVER). 설정의 연결된 계정에 씁니다. */
  loginProviders: string[];
  myProfile: MyProfile | null;
  /** 화면에 보일 내 이름(맛객 닉네임 우선) */
  nickname: string;

  /**
   * 발견 지도·목록에 보일 장소: 검색어가 있으면 검색 결과, 없으면 지도에 보이는 범위(setSearchArea) 안의 장소입니다(피하고 싶은
   * 조건이 있는 곳은 서버가 뺌). 앱 전체 장소가 아니므로 다른 화면은 자기 장소를 따로 받습니다(피드·맛객 프로필·내 지도의 markedPlaces).
   * 작성자 정보는 커뮤니티 프로필로 맞춰져 있습니다.
   */
  places: Place[];
  /** 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소(공개 기록 담음). 내 지도·나 탭·별로였던 곳이 장소 정보를 찾을 때 씁니다. */
  markedPlaces: Place[];
  /** 화면이 따로 받은 장소(피드·맛객 프로필 등)의 작성자 프로필을 places와 같게 채웁니다(피하고 싶은 조건은 서버가 이미 뺌). */
  preparePlaces: (places: Place[]) => Place[];
  /** 내 비공개 기록 장소 */
  privatePlaces: Place[];
  /** 내가 기록한 장소(공개·비공개) */
  myRecords: Place[];
  recentPlaces: Place[];
  /** 최근 본 곳의 장소 ID별 마지막으로 본 시각(ISO-8601). 최근 본 곳 화면의 날짜 띠에 씁니다. */
  recentViewedAt: Record<string, string>;
  likedPlaceIds: string[];
  /** 다녀온 곳(빠른 저장·기록한 적 있는 곳). 기록을 지워도 남아 내 지도의 다녀온 곳·나 탭의 기록할 곳에 보입니다. */
  visitedPlaceIds: string[];
  /** 다녀왔지만 별로였던 곳(하트 아님). 지도에서 빠지고 맛객 신뢰에 반영됩니다. */
  dislikedPlaceIds: string[];
  /** 하트한 날 · 다녀온 곳이 된 날 · 별로라고 한 날(장소 ID → ISO-8601). 내 목록의 날짜 띠에 씁니다. */
  markedAt: MarkedAt;
  /**
   * 그 가게에 들른 근거(다녀온 곳, 별로였던 곳)가 있는 장소. 이곳은 위치 확인 없이 별로였어요를 고를 수 있습니다.
   * 기록은 다녀온 곳만 위치 확인 없이 남길 수 있습니다(장소 모듈 PlaceRecordService).
   */
  visitProofPlaceIds: string[];
  /** 지금 보고 있는 맛집 상세(#place/<id>)의 장소. 없으면 불러오는 중이거나 찾을 수 없음 */
  activePlace?: Place;
  /** 수정할 내 기록(#register/<id>)을 찾습니다. */
  editablePlace: (id: string) => Place | undefined;

  subscriptions: ActiveSubscription[];
  subscriptionIds: string[];
  currentFreeSubscription?: ActiveSubscription;
  /**
   * 나를 구독한 사람(서버가 유료 먼저 20명씩 나눠 줌, 받은 만큼 이어 붙임)과 전체 유료·무료 수. 더 받기는
   * actions.loadMoreIncomingSubscriptions입니다.
   */
  incomingSubscriptions: IncomingSubscriptions;
  isIncomingLoadingMore: boolean;
  /** 내가 신고했고 아직 확인 전인 맛객. 이 맛객의 신고 버튼은 "신고했어요"로 막습니다. */
  reportedTasterIds: string[];
  /** 커뮤니티 정보 처음 불러오기 상태. 프로필 편집·구독 관리가 불러오는 중·실패(다시 불러오기는 actions.refreshCommunity)를 그립니다. */
  communityStatus: CommunityStatus;

  /** 장소 작성자와 커뮤니티 맛객을 합친 목록(구독 관계만 있는 계정 포함, 프로필 열기용) */
  tasters: Taster[];
  /** 공개 기록을 남긴 맛객만(맛객 탭 둘러보기·검색) */
  browseTasters: Taster[];
  tasterById: Map<string, Taster>;
  /** 맛객별 공개 기록 숫자(서버가 셈, app/useTasterStats). "기록 N곳"·분야와 공개 기록이 있는 맛객인지에 씁니다. */
  tasterStats: TasterStatsMap;
  tasterStatsStatus: TasterStatsStatus;
  /** 취향 점수나 신뢰 등급이 있고 아직 구독하지 않은 맛객(models/trust compareByTrust 순) */
  recommendedTasters: Taster[];
  /** 태그 사전(공통 정보, 앱을 연 동안 한 번만 받음, app/usePublicInfo). */
  tasteTags: TasteTag[];
  /** 분류별 고를 수 있는 수(관리자가 정함, models/tasteTags tagLimitOf). */
  tagLimits: TagLimits;
  /** 피하고 싶은 조건으로 맛집을 빼는 기준 안내(서버가 운영 설정 값으로 만듦). 못 받았으면 빈 글자라 안내를 그리지 않습니다. */
  avoidRuleText: string;
  /** 판매 중인 유료 구독 상품(기간 순). 구독 선택 화면이 여기서만 고릅니다. */
  subscriptionPlans: SubscriptionPlan[];
  /** 구독 시트를 열어 둔 맛객. 없으면 null */
  subscriptionTarget: Taster | null;

  /** 알림함(서버가 20개씩 나눠 줌, 받은 만큼 이어 붙임). 수는 전체 기준이고, 더 받기는 actions.loadMoreNotifications입니다. */
  notificationFeed: NotificationFeed;
  isNotificationLoading: boolean;
  isNotificationLoadingMore: boolean;
  notificationError: string;
  hasUnread: boolean;

  /**
   * 내 맛집 상태(내 기록 · 하트 · 다녀온 곳 · 별로였던 곳 · 최근 본 곳)를 처음 불러온 결과. 나 탭 목록과 기록 수정은 지도 검색의
   * isLoading 대신 이것을 보고, 못 받았으면 actions.reloadMyPlaces로 다시 불러옵니다.
   */
  myPlacesStatus: MyPlacesStatus;
  /** 발견 장소(places: 보이는 지도 범위·검색어)를 불러오는 중인지와 그 오류 문구. 발견 화면만 봅니다. */
  isLoading: boolean;
  error: string;
  /** 지금 주소의 맛집 상세 요청 상태(지도 검색 상태와 따로). 상세 화면이 목록에 없는 곳을 기다리거나 실패를 알릴 때 씁니다. */
  placeDetailStatus: PlaceDetailStatus;
  /** 지도 검색어 */
  query: string;
  /** places를 받은 검색어(다듬은 값, 아직 못 받았으면 null). 지금 검색어와 다르면 places는 이전 검색의 결과입니다. */
  placesQuery: string | null;
  setQuery: (query: string) => void;
  /** 발견 지도에 지금 보이는 범위를 알립니다. 검색어가 없으면 이 범위 안의 장소를 받습니다(app/usePlaceSearch). */
  setSearchArea: (area: MapArea) => void;

  isMyTasterId: (tasterId: string) => boolean;
  /** 목록 타일에 쓸 내 사진(있으면) */
  photoFor: (placeId: string) => string | undefined;

  actions: {
    retry: () => void;
    /** 맛집 상세를 다시 불러옵니다(상세 요청이 실패했을 때). */
    retryPlaceDetail: () => void;
    /** 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객의 전체 기록을 받아 상세에 채웁니다. 실패하면 오류를 던집니다. */
    loadPlaceRecord: (placeId: string, tasterId: string) => Promise<void>;
    /** 내 맛집 상태를 다시 불러옵니다(myPlacesStatus가 failed일 때). */
    reloadMyPlaces: () => void;
    /** 맛객 숫자를 다시 받습니다(tasterStatsStatus가 failed일 때). */
    reloadTasterStats: () => void;
    notify: (notice: AppNotice) => void;
    /** 하트 버튼: 빈 하트는 바로 가볼 곳으로 저장하고, 찬 하트는 고르는 시트를 열어 저장이 끝날 때까지 기다립니다. */
    chooseLike: (placeId: string) => Promise<void>;
    undoDislike: (placeId: string) => Promise<void>;
    /** "다녀왔는데 별로였어요"로 남깁니다(들른 근거가 없으면 가게 근처인지 확인). 남겼으면 true입니다. */
    markDisliked: (placeId: string) => Promise<boolean>;
    /**
     * 카카오에서 검색한 가게를 가볼 곳으로 저장하고 저장된 장소를 돌려줍니다. 내 기록이 있는 가게면 하트 없이 장소만 돌려주고
     * isOwnRecord가 true입니다. 실패하면 오류를 던집니다.
     */
    saveWishPlace: (place: KakaoPlaceResult) => Promise<{ place: Place; isOwnRecord: boolean }>;
    openSubscription: (tasterId: string) => void;
    closeSubscription: () => void;
    /**
     * 맛객을 구독하고 새 구독 목록을 반영한 뒤 돌아옵니다(구독 선택 시트). 유료는 고른 상품의 기간(termMonths), 무료는 null입니다.
     * 실패하면 오류를 던집니다.
     */
    subscribe: (
      targetAccountId: string,
      type: "FREE" | "PAID",
      isFreeReplacementConfirmed: boolean,
      termMonths: number | null,
    ) => Promise<SubscribeResult>;
    /** 구독 목록만 다시 받아 반영하고 돌려줍니다. 실패하면 오류를 던집니다. */
    reloadSubscriptions: () => Promise<ActiveSubscription[]>;
    /**
     * 무료 구독은 바로 해지하고, 유료 구독은 해지 예약합니다(freeAfterEnd면 끝나고 무료로 이어 감). 묻는 창은 tasterData의 askEndSubscription입니다.
     * 아래 구독 바꾸기 셋은 실패를 스스로 알리고 false를 돌려줘, 구독 관리 시트가 저장된 때만 닫습니다.
     */
    endSubscription: (subscription: ActiveSubscription, freeAfterEnd: boolean) => Promise<boolean>;
    /** 유료 구독의 해지 예약을 취소합니다(자동 연장 다시 켬). */
    resumeSubscription: (subscription: ActiveSubscription) => Promise<boolean>;
    /**
     * 무료로 구독 중인 맛객을 termMonths 기간의 유료 구독으로 바꿉니다(무료 자리가 빔, 정식 결제 전이라 받지 않음). 묻는 창은 tasterData의
     * confirmUpgradeToPaid입니다.
     */
    upgradeToPaid: (subscription: ActiveSubscription, termMonths: number) => Promise<boolean>;
    /** 맛객을 신고합니다. 기록에서 신고했으면 placeId를 넘깁니다. 실패하면 오류를 던집니다. */
    reportTaster: (tasterId: string, reason: TasterReportReason, memo: string, placeId?: string) => Promise<void>;
    /** 저장된 장소를 돌려줍니다. 새 기록은 부른 화면이 완료 화면을 그리고, 수정은 저장 뒤 상세로 옮깁니다. */
    register: (place: NewPlace) => Promise<Place>;
    /** 내 기록의 공개 범위만 바꿉니다. 기록 내용은 그대로 남습니다. */
    changeOwnRecordVisibility: (place: Place, visibility: RecordVisibility) => Promise<void>;
    /** 이 장소의 내 기록을 지웁니다. 이미 지워진 기록(404)이면 화면을 맞추고 알립니다. */
    deleteOwnRecord: (place: Place) => Promise<void>;
    refreshCommunity: () => Promise<void>;
    refreshNotifications: (shouldShowLoading?: boolean) => Promise<NotificationFeed | null>;
    /** 알림함 다음 묶음을 받아 붙입니다(목록 끝 ListMore). */
    loadMoreNotifications: () => Promise<void>;
    /** 나를 구독한 사람 다음 묶음을 받아 붙입니다(목록 끝 ListMore). */
    loadMoreIncomingSubscriptions: () => Promise<void>;
    markNotificationRead: (item: UserNotification) => void;
    markAllNotificationsRead: () => void;
    deleteNotification: (notificationId: string) => void;
    deleteAllNotifications: () => Promise<void>;
    requestTag: (input: TagRequestInput) => Promise<TagRequest>;
    /** 그 종류의 내 제안 최근 20건입니다(서버가 종류별로 셈). */
    loadTagRequests: (requestType: TagRequest["requestType"]) => Promise<TagRequest[]>;
    /**
     * 프로필 설정을 저장하고 화면 상태와 맛객 목록을 새로 맞춘 뒤 완료 안내를 띄웁니다. 실패하면 서버 값을 다시 받아 맞추고 오류를 던집니다
     * (글·태그만 저장되고 사진에서 실패하면 services/profile의 ProfilePartlySavedError).
     */
    saveProfile: (changes: ProfileChanges) => Promise<void>;
    logout: () => void;
  };
};

export const AppDataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const value = useContext(AppDataContext);
  if (!value) throw new Error("useAppData는 App 안에서만 쓸 수 있어요.");
  return value;
}
