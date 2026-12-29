/** 커뮤니티(프로필·취향 태그·구독·알림·신고) 자료형입니다. 서버 JSON 필드 이름을 그대로 씁니다. */
import { MODERATION_RULES, PROFILE_RULES } from "./appRules";
import type { CursorPage } from "../utils/cursorPage";

/** 맛객 닉네임 최대 글자 수입니다(서버 검증·자동 닉네임 자르기와 같은 값, shared/app-rules.json). */
export const MAX_NICKNAME_LENGTH = PROFILE_RULES.nicknameMax;
/** 활동 지역 최대 곳 수입니다(프로필 편집 보드 15-01, DB 제약도 같은 수). */
export const MAX_ACTIVITY_REGIONS = PROFILE_RULES.activityAreasMax;

/**
 * 내가 구독 중인 맛객 한 명입니다. 유료 구독은 고른 개월 수로 자동 연장되고(autoRenew), 해지하면 바로 끝나지 않고 해지 예약이
 * 되어 종료일(endAt)까지 이용합니다(결제한 구독료는 환불하지 않음, docs/subscription-payment.md). freeAfterEnd는 해지 예약한
 * 유료 구독이 끝나면 무료 구독으로 이어 가는지입니다. 무료 구독은 autoRenew true · freeAfterEnd false입니다.
 * priceAmount는 지금 회차의 구독료(원, 관리자가 정한 구독 상품 가격)입니다. 정식 결제 전에는 요금을 받지 않아 "지금은 무료"로 보여 줍니다.
 */
export type ActiveSubscription = {
  subscriptionId: string;
  targetAccountId: string;
  targetNickname: string;
  subscriptionType: "FREE" | "PAID";
  termMonths: number | null;
  startAt: string;
  endAt: string | null;
  autoRenew: boolean;
  freeAfterEnd: boolean;
  priceAmount: number;
  /** 구독한 맛객이 신고로 임시로 가려졌는지. 화면은 HIDDEN_TASTER_NAME 줄로 보이고 프로필 보기를 막습니다(SubscriptionView). */
  hiddenByReports: boolean;
};
/**
 * 구독 관리 목록 한 묶음입니다. 서버가 구독 종류로 거르고 최근에 구독한 것부터 20명씩 나눠 줍니다(SubscriptionService.subscriptions,
 * screens/tasters/useSubscribedList).
 */
export type SubscriptionPage = CursorPage<ActiveSubscription>;
/**
 * 무료 구독 자리 하나(지금 무료로 구독 중인 맛객, "끝나면 무료로 이어 가기"를 건 유료 구독)입니다. 구독자마다 많아야 한 건이라
 * 확인창이 이름을 말할 수 있게 ID 묶음과 함께 옵니다(서버 SubscriptionSlot).
 */
export type SubscriptionSlot = Pick<ActiveSubscription, "subscriptionId" | "targetAccountId" | "targetNickname">;
/**
 * 화면 곳곳의 "구독 중인지"(피드 · 맛집 상세 구독 표시 · 맛객 프로필 구독 버튼 · 나 탭 수 · 구독 관리 칩 수)에 쓰는 내 구독 ID 묶음입니다
 * (서버 SubscriptionService.marks). 로그인할 때 한 번 받고, 구독을 바꾸면 바뀐 한 명만 다시 물어 고칩니다(app/subscriptionChanges).
 * tasterIds는 최근에 구독한 것부터입니다. 피드·스토리는 이 묶음을 서버로 보내지 않고 서버가 같은 조건으로 구독 맛객을 구합니다(바뀐 것을
 * 알아 다시 받는 데만 씀).
 */
export type SubscriptionMarks = {
  tasterIds: string[];
  free: SubscriptionSlot | null;
  freeAfterEnd: SubscriptionSlot | null;
};
/** 아직 받지 않았거나 구독이 없는 ID 묶음입니다(둘러보기 앱도 씀). */
export const EMPTY_SUBSCRIPTION_MARKS: SubscriptionMarks = {
  tasterIds: [],
  free: null,
  freeAfterEnd: null,
};
/**
 * 맛객 한 명에 대한 내 구독(구독 중이 아니면 null)과 무료 자리 둘입니다(서버 SubscriptionService.ofTaster). 맛객 프로필이 그 맛객만
 * 묻고(screens/tasters/useTasterSubscription), 구독을 바꾼 뒤에도 이 응답으로 ID 묶음을 고칩니다.
 */
export type TasterSubscription = {
  subscription: ActiveSubscription | null;
  free: SubscriptionSlot | null;
  freeAfterEnd: SubscriptionSlot | null;
};
/** 구독 관리 칩(전체 · 무료 · 유료)의 수입니다. 무료는 한 명뿐이라 ID 묶음만으로 셉니다(목록과 서버 조건이 같음). */
export function subscriptionCounts(
  tasterIds: string[],
  free: SubscriptionSlot | null,
): Record<"all" | "FREE" | "PAID", number> {
  const freeCount = free ? 1 : 0;
  return { all: tasterIds.length, FREE: freeCount, PAID: tasterIds.length - freeCount };
}
/**
 * 판매 중인 유료 구독 상품입니다(커뮤니티 SubscriptionPlanCatalog, 공개 API). 기간(1·3·6·12개월)마다 관리자 "운영 설정"에서 판매를
 * 켜고 가격(priceAmt, 원)을 정합니다. 정식 결제 전이라 가격과 상관없이 지금은 받지 않습니다. 구독 선택 화면은 이 목록에서만 고릅니다.
 */
export type SubscriptionPlan = {
  termMonths: number;
  priceAmt: number;
};
/** 구독 신청 결과입니다. 새 구독 내용은 신청 뒤 그 맛객의 구독 한 건만 다시 물어 씁니다(app/useCommunity). */
export type SubscribeResult = {
  replacedFreeNickname: string | null;
};
/**
 * 나를 구독한 사람입니다. 서버가 유료 구독자부터, 그 안에서 최근에 구독한 사람부터 20명씩 나눠 주고(SubscriptionService.subscribers)
 * 화면은 받은 묶음을 이어 붙여 둡니다(app/useCommunity). 유료·무료 수는 받은 만큼이 아니라 전체 수입니다.
 */
export type IncomingSubscriptions = CursorPage<IncomingSubscription> & { paidCount: number; freeCount: number };
/** 나를 구독한 사람 전체 수(받은 만큼이 아님): 구독 관리 "총 구독자 N명" · 나 탭 · 내 프로필 구독자 수가 함께 씁니다. */
export function incomingTotalOf(incoming: Pick<IncomingSubscriptions, "paidCount" | "freeCount">): number {
  return incoming.paidCount + incoming.freeCount;
}
/** 아직 받지 않았거나 구독자가 없는 목록입니다(둘러보기 앱도 씀). */
export const EMPTY_INCOMING_SUBSCRIPTIONS: IncomingSubscriptions = {
  items: [],
  nextCursor: null,
  paidCount: 0,
  freeCount: 0,
};
export type IncomingSubscription = {
  subscriptionId: string;
  subscriberAccountId: string;
  /** 가려진 구독자면 서버가 보내지 않습니다(null). */
  subscriberNickname: string | null;
  avatar: string | null;
  avatarVariant: number;
  subscriptionType: "FREE" | "PAID";
  /** 이번 구독을 시작한 시각(ISO-8601, 해지 뒤 다시 구독하면 그날). 화면은 "N부터 구독" 한 줄(IncomingList, "N개월째"는 2026-12-03에 뺌) */
  subscribedAt: string;
  /** 유료가 종료일에 이어지는지. false면 해지 예약(종료일까지 이용). 무료는 늘 true */
  autoRenew: boolean;
};
export type UserNotification = {
  /** 알림 종류입니다. 커뮤니티 모듈 NotificationType, DB ck_user_notifications_type과 같은 값입니다. */
  notificationType: "PLACE_RECORD_CREATED" | "TASTER_NEW_PLACE" | "NEW_SUBSCRIBER" | "SYSTEM_NOTICE";
  notificationId: string;
  title: string;
  message: string;
  /**
   * 눌렀을 때 이동할 곳(PLACE: 장소 상세, MY_SUBSCRIBERS: 내 구독자). 커뮤니티 모듈 NotificationService의 대상 상수,
   * DB ck_user_notifications_target_type과 같은 값입니다. 대상 종류와 ID는 늘 함께 있거나 함께 비어 있습니다.
   */
  targetType: "PLACE" | "MY_SUBSCRIBERS" | null;
  targetId: string | null;
  createdAt: string;
  readAt: string | null;
};
/** 하루(기기 시간대의 날짜 "2026-12-18")의 알림 수입니다(서버 NotificationModels.DayCount). */
type NotificationDayCount = { day: string; count: number };
/**
 * 알림함입니다. 서버가 20개씩 나눠 주고(NotificationService.list) 화면은 받은 묶음을 이어 붙여 둡니다(app/useNotifications).
 * 아래 수는 받은 만큼이 아니라 보관 기간 안 알림 전체 기준이라, 날짜 띠의 "N개"·"지난 알림 N개"와 빈 알림함 안내가 다 받기 전에도 맞습니다.
 */
export type NotificationFeed = CursorPage<UserNotification> & {
  unreadCount: number;
  totalCount: number;
  /** 날마다 알림 수(최근 날부터). 화면 시간대로 나눈 값입니다(요청에 기기 시간대를 보냄). */
  dayCounts: NotificationDayCount[];
};
/** 아직 받지 않았거나 모두 지운 알림함입니다(둘러보기 앱도 씀). */
export const EMPTY_NOTIFICATION_FEED: NotificationFeed = {
  items: [],
  nextCursor: null,
  unreadCount: 0,
  totalCount: 0,
  dayCounts: [],
};
/** 알림 수신 설정. 본인 맛집 기록 완료 알림은 설정과 관계없이 받습니다. */
export type NotificationSettings = {
  /** 구독 중인 맛객의 새 공개 기록 */
  tasterNewPlace: boolean;
  /** 나를 새로 구독한 사람 */
  newSubscriber: boolean;
  /** 맛다공 소식·이벤트 */
  serviceNews: boolean;
};

export type MyProfile = {
  accountId: string;
  nickname: string;
  profileImgUrl: string | null;
  avatarVariant: number;
  profileCoverUrls: string[];
  activityScope: ActivityScope;
  /** 활동 지역(최대 MAX_ACTIVITY_REGIONS곳, 고른 순서). 여행 위주면 빈 목록입니다. */
  activityRegions: string[];
  intro: string | null;
  /** 취향 태그(매장 이용을 뺀 모든 분류). 맛객 프로필에 보이고 맛객 취향 %에도 씁니다. */
  profileTags: string[];
  /** 나만 보는 피하고 싶은 조건(매장 이용 태그). 이 조건이 있는 맛집은 내 목록·지도에서 뺍니다. */
  excludedTags: string[];
  /** 신고가 쌓여 자동으로 가려졌으면 true. 다른 맛객에게 프로필·기록이 보이지 않고 새 기록을 남길 수 없습니다. */
  hiddenByReports: boolean;
};
/**
 * 소개를 쓰지 않은 맛객에게 보여 주는 기본 소개입니다. 서버는 소개를 비워 두고(커뮤니티 DB user_profiles.intro NULL) 화면이 이 문구로 채우며,
 * 프로필 편집 소개 칸에는 흐린 예시로 둡니다(2026-12-11 사용자 결정).
 */
export const DEFAULT_INTRO = "맛있는 장소를 찾아 기록하고 있어요.";

/**
 * 신고로 임시로 가려진 맛객을 구독 목록에서 부르는 이름입니다(닉네임 · 사진 대신, 2026-12-11 사용자 결정). 서버가 알림 글에
 * 쓰는 이름과 같은 값입니다(shared/app-rules.json).
 */
export const HIDDEN_TASTER_NAME = MODERATION_RULES.hiddenTasterName;

/**
 * 신고로 가려진 동안의 안내(hiddenByReports). 나 탭 맨 위·공개 프로필 편집·기록하기가 같은 문구를 씁니다(서버 알림도 같은 문장에 이의 신청 안내만 덧붙임, shared/app-rules.json). 가려져도 맛객 활동만
 * 멈추고 다른 기능은 그대로 쓴다는 것을 함께 알립니다(2026-12-16 사용자 결정).
 */
export const HIDDEN_BY_REPORTS_NOTICE = {
  title: MODERATION_RULES.hiddenNoticeTitle,
  message: MODERATION_RULES.hiddenNoticeMessage,
};

/** 맛객 신고 이유입니다. 커뮤니티 모듈 ReportReason과 같습니다. */
export type TasterReportReason =
  | "ILLEGAL_PHOTO"
  | "ADVERTISING"
  | "ABUSIVE"
  | "DEFAMATION"
  | "IMPERSONATION"
  | "SPAM"
  | "OTHER";

/**
 * 맛객 신고 이유의 이름입니다. label은 신고 창(TasterReportSheet)의 고르기 이름, short는 가려진 맛객에게 받은 신고를 알릴 때 쓰는
 * 짧은 이름입니다(나 탭 안내·이의 신청 "광고 4건"). 다공 관리자 reportParts.REASON_LABELS가 short와 같은 이름을 씁니다.
 */
export const TASTER_REPORT_REASONS: readonly { value: TasterReportReason; label: string; short: string }[] = [
  { value: "ILLEGAL_PHOTO", label: "불법·음란한 사진", short: "불법·음란 사진" },
  { value: "ADVERTISING", label: "광고·홍보", short: "광고" },
  { value: "ABUSIVE", label: "욕설·불쾌한 표현", short: "욕설" },
  { value: "DEFAMATION", label: "비방·사실이 아닌 내용", short: "비방" },
  { value: "IMPERSONATION", label: "다른 사람 사칭", short: "사칭" },
  { value: "SPAM", label: "같은 글 도배", short: "도배" },
  { value: "OTHER", label: "기타", short: "기타" },
];

/** 받은 신고 이유의 짧은 이름입니다. */
export function reportReasonShort(reason: TasterReportReason): string {
  return TASTER_REPORT_REASONS.find((item) => item.value === reason)?.short ?? "기타";
}

/** 설정 "차단한 맛객" 목록의 한 줄입니다(서버 BlockModels.BlockedTasterView). avatar가 없으면 기본 캐릭터(avatarVariant)를 그립니다. */
export type BlockedTaster = {
  tasterId: string;
  tasterName: string;
  avatar: string | null;
  avatarVariant: number;
  blockedAt: string;
};

/**
 * 신고로 가려진 내 상태입니다(커뮤니티 TasterAppealService.ModerationStatus). reports는 남은 신고의 이유별 건수이고, 누가 신고했는지는
 * 오지 않습니다. 이의 신청은 가려진 동안 한 번에 하나이고, 처리된 뒤에는 nextAppealAt(운영 설정의 날 수, 처음 15일 뒤)부터 다시 낼 수 있습니다.
 */
export type ModerationStatus = {
  hiddenAt: string | null;
  reports: { reason: TasterReportReason; count: number }[];
  appeal: {
    status: "PENDING" | "REJECTED" | "ACCEPTED";
    requestedAt: string;
    reply: string | null;
    handledAt: string | null;
  } | null;
  canAppeal: boolean;
  nextAppealAt: string | null;
};

export const ACTIVITY_SCOPES = ["LOCAL", "TRAVEL", "BOTH"] as const;
export type ActivityScope = (typeof ACTIVITY_SCOPES)[number];

/**
 * 맛객의 분야: 공개 기록의 가게 분류로 서버가 정한 식당 · 카페·디저트 · 둘 다(반반)입니다(서버 TasterView.kind). 스스로 고르게 하지
 * 않는 것은 스스로 정한 값보다 실제 기록이 정확하기 때문입니다(2026-12-11 사용자 결정).
 */
export type TasterKind = "RESTAURANT" | "CAFE_DESSERT" | "BOTH";

/** 맛객 탭 정렬(서버 TasterSort): 추천순(믿고 가는 맛객 → 신뢰 % → 취향 % → 입맛 다름) · 구독자 많은 순 · 기록 많은 순 */
export type BrowseSort = "TASTE" | "SUBSCRIBERS" | "RECORDS";

/**
 * 맛객 탭의 지역 조건(서버 TasterScope): 전체 지역 · 내 주변(지금 위치 가까이에 기록) · 내 지역(프로필에 등록한 내 활동 지역) ·
 * 여행·드라이브 맛객
 */
export type TasterScope = "ALL" | "NEARBY" | "MY_AREA" | "TRAVEL";

/** 구독 여부 거르기(전체 · 구독 중 · 구독 안 함)입니다. 발견(서버 DiscoverScope)과 맛객 탭(서버 SubscriptionFilter)이 같은 값을 씁니다. 칩은 components/FilterChips SubscriptionChip입니다. */
export type SubscriptionFilter = "ALL" | "SUBSCRIBED" | "UNSUBSCRIBED";
export type TasteTag = {
  name: string;
  /**
   * 태그 분류. 커뮤니티 모듈 TasteTagGroup과 같은 값(DB CHECK로 고정)입니다. 이름·안내는 models/tasteTags.ts에 두고, 분류 순서
   * (DB taste_tag_groups.sort_order)와 고를 수 있는 수는 서버가 태그 사전 groups로 줍니다(TagGroupLimit, sortGroupsByCatalog).
   */
  tagGroup: "CUISINE" | "TASTE" | "CAFE" | "TRAVEL" | "MOOD" | "OCCASION" | "VISIT";
  /**
   * 매장 이용(VISIT) 태그의 역할(커뮤니티 TasteTagModels.VisitRole, DB taste_tags.visit_role). 다른 분류는 null입니다.
   * SEEK(찾아가는 이유)는 발견 필터에만, AVOID(피하는 이유)는 피하고 싶은 조건에만, BOTH(사람마다 다름)는 두 곳 모두에 보입니다.
   * 기록하기의 매장 이용은 역할과 관계없이 모두 고릅니다.
   */
  visitRole?: "SEEK" | "AVOID" | "BOTH" | null;
  /**
   * 매장 이용 태그의 하나만 고르기 묶음(커뮤니티 TasteTagView.pickOneKey). 같은 값끼리는 기록 하나에 하나만 고릅니다(예: 주차 편리·
   * 주차 어려움, useRecordTaste). 묶음이 없으면 null입니다. 관리자 "태그 관리"에서 정합니다.
   */
  pickOneKey: string | null;
  /**
   * 관리자가 "태그 관리"에서 숨긴 태그(커뮤니티 TasteTagView.hidden). 새로 고르는 목록(TasteTagPicker)에서는 빼되, 이미 고른
   * 태그는 그대로 보이고 기록의 태그 묶음(groupTagsByDictionary)에도 그대로 씁니다.
   */
  hidden: boolean;
};
/**
 * 분류 하나에서 고를 수 있는 수입니다(커뮤니티 TagGroupLimits, 관리자 "태그 관리"에서 정함). profileMax는 프로필 취향 태그(매장 이용은
 * 피하고 싶은 조건) 수, recordMax는 기록 한 건의 태그(매장 이용은 매장 이용 정보) 수입니다. 서버가 같은 값으로 다시 막습니다.
 */
export type TagGroupLimit = {
  tagGroup: TasteTag["tagGroup"];
  profileMax: number;
  recordMax: number;
};
/**
 * 태그 사전 응답입니다(공개 API /public/taste-tags). 앱은 처음 한 번만 받습니다(services/publicInfo loadTasteTagCatalog).
 * groups는 분류 순서(DB taste_tag_groups.sort_order)대로 옵니다.
 */
export type TasteTagCatalog = {
  groups: TagGroupLimit[];
  tags: TasteTag[];
};

/** 태그·매장 이용 정보 제안입니다. 길이 한도는 TasteTagRequestScreen과 커뮤니티 모듈 TasteTagModels.TagRequest가 같습니다. */
export type TagRequestInput = {
  requestType: "TAG" | "PLACE_INFO";
  name: string;
  tagGroup: TasteTag["tagGroup"];
  reason: string;
};
/**
 * 내 제안 한 건입니다. 커뮤니티 모듈 TasteTagModels.TagRequestView와 같은 모양입니다(이유·검토 메모·검토 시각은 없으면 null).
 * status는 커뮤니티 모듈 TagRequestStatus, DB taste_tag_requests.request_st와 같은 값입니다.
 */
export type TagRequest = {
  requestType: "TAG" | "PLACE_INFO";
  requestId: string;
  tagName: string;
  tagGroup: TasteTag["tagGroup"];
  status: "PENDING" | "APPROVED" | "REJECTED";
  reason: string | null;
  reviewNote: string | null;
  requestedAt: string;
  reviewedAt: string | null;
};

/** 프로필 설정 화면이 저장을 요청할 때 넘기는 변경 내용입니다(사진 파일·삭제 표시 포함). */
export type ProfileChanges = {
  nickname: string;
  intro: string;
  avatarFile?: File;
  coverFiles?: File[];
  removedCoverPhotoIds: string[];
  shouldRemoveAvatar?: boolean;
  profileTags: string[];
  activityScope: ActivityScope;
  activityRegions: string[];
  excludedTags: string[];
};
