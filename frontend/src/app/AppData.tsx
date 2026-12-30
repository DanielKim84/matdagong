/** 화면들이 useAppData()로 꺼내 쓰는 앱 데이터·동작의 자료형과 Context, 앱 공통 안내 자료형입니다. */
import { createContext, useContext } from "react";
import type {
  ActiveSubscription,
  IncomingSubscriptions,
  MyProfile,
  NotificationFeed,
  ProfileChanges,
  SubscribeResult,
  SubscriptionSlot,
  TagRequest,
  TagRequestInput,
  TasteTag,
  TasterReportReason,
  TasterSubscription,
  UserNotification,
  SubscriptionPlan,
} from "../models/community";
import type { IconName } from "../components/Icon";
import type { NewPlace, Place, PlaceSummary, RecordVisibility, Taster } from "../models/place";
import type { TagLimits } from "../models/tasteTags";
import type { PublicInfoState } from "./usePublicInfo";

/** 안내창 종류입니다. 확인창 tone으로 같은 이름 그대로 띄웁니다(실패는 느낌표, 안내는 i, 끝남은 체크). icon으로 뜻에 맞는 아이콘을 고릅니다. */
/** 알림 종류입니다. 알림창(components/NotificationDialog)의 색 이름(NoticeTone)과 같은 값이라 그대로 넘깁니다. */
type NoticeKind = "info" | "success" | "error";
/** 맛집 상세 요청 상태: 불러오는 중 · 받음 · 없는 맛집(404, 지웠거나 볼 수 없음) · 그 밖의 실패 */
export type PlaceDetailStatus = "loading" | "loaded" | "missing" | "failed";
/** 커뮤니티 정보(내 프로필·구독) 처음 불러오기 상태: 불러오는 중 · 받음 · 실패. 한 번 받은 뒤의 새로고침 실패는 받음 그대로입니다(useCommunity). */
export type CommunityStatus = "loading" | "loaded" | "failed";

export type AppNotice = { kind: NoticeKind; title: string; message: string; icon?: IconName };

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
   * 화면 표시용 내 장소 ID 묶음입니다(app/useMyPlaces, 로그인할 때 한 번 받고 활동마다 바뀐 곳만 고침). 장소 내용(목록)은 화면마다 서버에서
   * 나눠 받습니다(hooks/useMyPlaceList, 2026-12-22 점검 7번).
   */
  likedPlaceIds: string[];
  /** 다녀온 곳(빠른 저장·기록한 적 있는 곳). 기록을 지워도 남아 내 지도의 다녀온 곳·나 탭의 기록할 곳에 보입니다. */
  visitedPlaceIds: string[];
  /** 다녀왔지만 별로였던 곳(하트 아님). 지도에서 빠지고 맛객 신뢰에 반영됩니다. */
  dislikedPlaceIds: string[];
  /** 내 기록(공개·나만 보기)이 있는 곳. 이곳은 하트 대신 "내 기록"을 보여 주거나 하트를 숨깁니다(app/useMyRecordIds). */
  recordedPlaceIds: string[];
  /**
   * 그 가게에 들른 근거(다녀온 곳, 별로였던 곳)가 있는 장소. 이곳은 위치 확인 없이 별로였어요를 고를 수 있습니다.
   * 기록은 다녀온 곳만 위치 확인 없이 남길 수 있습니다(장소 모듈 PlaceRecordService).
   */
  visitProofPlaceIds: string[];
  /**
   * 지금 보고 있는 맛집 상세(#place/<id>)의 장소. 상세 응답 전에는 목록 줄로 잠깐 그린 장소(models/place previewPlace)이고, 없으면
   * 불러오는 중이거나 찾을 수 없음입니다.
   */
  activePlace?: Place;

  /**
   * 구독 중인 맛객 ID(최근에 구독한 것부터)입니다. 화면 곳곳의 "구독 중인지"·나 탭 수·구독 관리 칩 수가 씁니다. 아래 셋과 함께 서버의
   * 구독 ID 묶음(GET /subscriptions/marks)을 로그인할 때 한 번 받고, 구독을 바꾸면 바뀐 한 명만 다시 물어 고칩니다(app/useCommunity,
   * app/subscriptionChanges). 구독 내용(회차·만료일·자동 연장)은 구독 관리 목록이 20명씩, 맛객 프로필이 그 맛객 한 건만 받습니다.
   */
  subscriptionIds: string[];
  /** 지금 무료로 구독 중인 맛객(무료 구독은 한 명뿐). 없으면 null */
  freeSubscription: SubscriptionSlot | null;
  /** "끝나면 무료로 이어 가기"를 걸어 둔 유료 구독(한 건뿐). 없으면 null */
  freeAfterEndSubscription: SubscriptionSlot | null;
  /**
   * 나를 구독한 사람(서버가 유료 먼저 20명씩 나눠 줌, 받은 만큼 이어 붙임)과 전체 유료·무료 수. 더 받기는
   * actions.loadMoreIncomingSubscriptions입니다.
   */
  incomingSubscriptions: IncomingSubscriptions;
  isIncomingLoadingMore: boolean;
  /** 나를 구독한 사람 다음 묶음을 못 받았는지(목록 끝 "더 불러오지 못했어요 · 다시 불러오기") */
  isIncomingMoreFailed: boolean;
  /** 내가 신고했고 아직 확인 전인 맛객. 이 맛객의 신고 버튼은 "신고했어요"로 막습니다. */
  reportedTasterIds: string[];
  /** 커뮤니티 정보 처음 불러오기 상태. 프로필 편집·구독 관리가 불러오는 중·실패(다시 불러오기는 actions.refreshCommunity)를 그립니다. */
  communityStatus: CommunityStatus;

  /**
   * 받아 둔 맛객 프로필(app/useTasterProfiles): 화면에 보이는 맛객(기록 작성자·구독한 맛객·나를 구독한 사람)만 서버에 물어 모읍니다.
   * 맛객 전체 명단이 아니라 여기에 없다고 없는 맛객이 아닙니다(맛객 프로필은 actions.loadTaster로 한 명을 받음).
   */
  tasterById: ReadonlyMap<string, Taster>;
  /** 태그 사전(공통 정보, 앱을 연 동안 한 번만 받음, app/usePublicInfo). */
  tasteTags: TasteTag[];
  /** 분류별 고를 수 있는 수(관리자가 정함, models/tasteTags tagLimitOf). */
  tagLimits: TagLimits;
  /** 피하고 싶은 조건으로 맛집을 빼는 기준 안내(서버가 운영 설정 값으로 만듦). 못 받았으면 빈 글자라 안내를 그리지 않습니다. */
  avoidRuleText: string;
  /** 판매 중인 유료 구독 상품(기간 순). 구독 선택 화면이 여기서만 고릅니다. */
  subscriptionPlans: SubscriptionPlan[];
  /** 구독 상품을 받는 중·받음·못 받음. 못 받았으면 유료 버튼 위에 안내와 "다시 불러오기"(actions.reloadPublicInfo)를 둡니다. */
  subscriptionPlansState: PublicInfoState;
  /** 구독 시트를 열어 둔 맛객. 없으면 null */
  subscriptionTarget: Taster | null;

  /** 알림함(서버가 20개씩 나눠 줌, 받은 만큼 이어 붙임). 수는 전체 기준이고, 더 받기는 actions.loadMoreNotifications입니다. */
  notificationFeed: NotificationFeed;
  isNotificationLoading: boolean;
  isNotificationLoadingMore: boolean;
  /** 알림 다음 묶음을 못 받았는지(목록 끝 "더 불러오지 못했어요 · 다시 불러오기") */
  isNotificationMoreFailed: boolean;
  notificationError: string;
  hasUnread: boolean;

  /** 지금 주소의 맛집 상세 요청 상태. 상세 화면이 목록에 없는 곳을 기다리거나 실패를 알릴 때 씁니다. */
  placeDetailStatus: PlaceDetailStatus;
  /** 발견 검색어 */
  query: string;
  setQuery: (query: string) => void;
  /**
   * 발견 목록·지도 핀을 다시 받을 차례입니다(app/useDiscoverSearch). 기록을 저장·수정하거나 actions.retry를 부르면 바뀌고, 발견 화면은
   * 이 값이 바뀌면 지금 조건으로 처음 묶음부터 다시 받습니다.
   */
  discoverRound: number;

  isMyTasterId: (tasterId: string) => boolean;

  actions: {
    /** 발견 목록·지도 핀을 지금 조건으로 다시 받습니다(discoverRound를 올림). */
    retry: () => void;
    /** 맛집 상세를 다시 불러옵니다(상세 요청이 실패했을 때). */
    retryPlaceDetail: () => void;
    /** 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객의 전체 기록을 받아 상세에 채웁니다. 실패하면 오류를 던집니다. */
    loadPlaceRecord: (placeId: string, tasterId: string) => Promise<void>;
    /** 화면이 따로 받은 장소(피드·스토리)의 작성자처럼 보이는 맛객의 프로필을 받아 둡니다. 이미 받은 맛객은 다시 묻지 않습니다. */
    requestTasters: (tasterIds: string[]) => void;
    /** 다른 길로 받은 맛객(맛객 탭 한 묶음)을 받아 둔 프로필에 담습니다. */
    rememberTasters: (tasters: Taster[]) => void;
    /** 맛객 한 명을 새로 받아 담고 돌려줍니다(맛객 프로필). 없거나 가려졌으면 null, 그 밖의 실패는 오류를 던집니다. */
    loadTaster: (tasterId: string) => Promise<Taster | null>;
    notify: (notice: AppNotice) => void;
    /**
     * 하트 버튼: 빈 하트는 바로 가볼 곳으로 저장하고, 찬 하트는 고르는 시트를 열어 저장이 끝날 때까지 기다립니다. place는 누른 목록
     * 줄(발견·피드)로, 주면 별로였어요 거리 확인·상세 미리 보기에 쓰도록 기억합니다(app/useLikeChoice).
     */
    chooseLike: (placeId: string, place?: PlaceSummary) => Promise<void>;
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
     * 맛객을 구독하고 그 맛객의 구독 한 건을 다시 물어 ID 묶음에 반영한 뒤 돌아옵니다(구독 선택 시트). 유료는 고른 상품의 기간(termMonths), 무료는 null입니다.
     * 실패하면 오류를 던집니다.
     */
    subscribe: (
      targetAccountId: string,
      type: "FREE" | "PAID",
      isFreeReplacementConfirmed: boolean,
      termMonths: number | null,
    ) => Promise<SubscribeResult>;
    /** 그 맛객에 대한 내 구독 한 건(과 무료 자리 둘)을 다시 물어 ID 묶음을 고치고 돌려줍니다. 실패하면 오류를 던집니다. */
    refreshSubscriptionOf: (tasterId: string) => Promise<TasterSubscription>;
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
    /**
     * 맛객을 차단하거나(blocked true) 차단을 풉니다. 차단하면 내 발견·피드·맛객 탭·맛집 상세에서 그 맛객과 기록이 빠지고 서로의
     * 구독이 끊깁니다. 실패하면 오류를 던집니다.
     */
    setTasterBlocked: (tasterId: string, blocked: boolean) => Promise<void>;
    /** 저장된 장소를 돌려줍니다. 새 기록은 부른 화면이 완료 화면을 그리고, 수정은 부른 화면이 상세로 옮깁니다(RecordFlow.save). */
    register: (place: NewPlace) => Promise<Place>;
    /** 내 기록의 공개 범위만 바꿉니다. 기록 내용은 그대로 남습니다. */
    changeOwnRecordVisibility: (place: Place, visibility: RecordVisibility) => Promise<void>;
    /** 이 장소의 내 기록을 지웁니다. 이미 지워진 기록(404)이면 화면을 맞추고 알립니다. */
    deleteOwnRecord: (place: Pick<Place, "id">) => Promise<void>;
    refreshCommunity: () => Promise<void>;
    /** 못 받은 공통 정보(태그 사전·안내 문장·구독 상품, app/usePublicInfo)를 다시 받습니다. */
    reloadPublicInfo: () => void;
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
     * 프로필 설정을 저장하고 화면 상태와 맛객 정보(취향 %)를 새로 맞춘 뒤 완료 안내를 띄웁니다. 실패하면 서버 값을 다시 받아 맞추고 오류를 던집니다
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
