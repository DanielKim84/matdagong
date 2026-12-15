/** 커뮤니티(프로필·취향 태그·구독·알림·신고) 자료형입니다. 서버 JSON 필드 이름을 그대로 씁니다. */

/**
 * 맛객 닉네임 최대 글자 수입니다. 커뮤니티 모듈 ProfileModels.MAX_NICKNAME_LENGTH(검증과 자동 닉네임 접미사 자르기)와
 * 같은 값입니다.
 */
export const MAX_NICKNAME_LENGTH = 12;
/** 활동 지역은 최대 3곳(프로필 편집 보드 15-01). 커뮤니티 모듈 ProfileModels.MAX_ACTIVITY_REGIONS·DB 제약(V45)과 같습니다. */
export const MAX_ACTIVITY_REGIONS = 3;

/**
 * 내가 구독 중인 맛객 한 명입니다. 유료 구독은 고른 개월 수로 자동 연장되고(autoRenew), 해지하면 바로 끝나지 않고 해지 예약이
 * 되어 종료일(endAt)까지 이용합니다(결제한 구독료는 환불하지 않음, docs/subscription-payment.md). freeAfterEnd는 해지 예약한
 * 유료 구독이 끝나면 무료 구독으로 이어 가는지입니다. 무료 구독은 autoRenew true · freeAfterEnd false입니다.
 * priceAmount는 지금 회차의 구독료(원)로, 정식 결제 전 유료 구독은 0원이라 "지금은 무료"로 보여 줍니다.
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
 * 정식 결제 전 유료 구독의 기간(개월). 0원이라 기간을 고르게 하지 않고 1개월씩 자동 연장합니다. 서버도 지금은 1개월만
 * 받습니다(커뮤니티 모듈 SubscriptionPlans.PAID_TERMS). 결제를 붙일 때 1·3·6·12개월로 넓히고 구독 선택 화면에서 고르게 합니다.
 */
export const PRELAUNCH_PAID_TERM_MONTHS = 1;
/** 구독 신청 결과입니다. 새 구독 내용은 신청 뒤 구독 목록을 다시 받아 씁니다. */
export type SubscribeResult = {
  replacedFreeNickname: string | null;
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
  /** 구독한 사람이 신고로 임시로 가려졌는지(IncomingSubscriptionView). 닉네임 · 사진 대신 HIDDEN_TASTER_NAME으로 보입니다. */
  hiddenByReports: boolean;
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
export type NotificationFeed = { items: UserNotification[]; unreadCount: number };
/** 알림 수신 설정. 본인 맛집 등록 완료 알림은 설정과 관계없이 받습니다. */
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
  /** 취향 태그(매장 이용을 뺀 모든 분류). 맛객 프로필에 보이고 맛객 취향 %에도 씁니다(옛 공개 스타일과 추천 취향을 하나로 합침). */
  profileTags: string[];
  /** 나만 보는 피하고 싶은 조건(매장 이용 태그). 이 조건이 있는 맛집은 내 목록·지도에서 뺍니다. */
  excludedTags: string[];
  /** 신고가 쌓여 자동으로 가려졌으면 true. 다른 맛객에게 프로필·기록이 보이지 않고 새 기록을 남길 수 없습니다. */
  hiddenByReports: boolean;
};
/** 신고로 가려진 동안의 안내(hiddenByReports). 나 탭 맨 위와 공개 프로필 편집 안내가 같은 문구를 씁니다. */
/**
 * 소개를 쓰지 않은 맛객에게 보여 주는 기본 소개입니다. 서버는 소개를 비워 두고(커뮤니티 V56) 화면이 이 문구로 채우며,
 * 프로필 편집 소개 칸에는 흐린 예시로 둡니다(2026-12-11 사용자 결정).
 */
export const DEFAULT_INTRO = "맛있는 장소를 찾아 기록하고 있어요.";

/**
 * 신고로 임시로 가려진 맛객을 구독 목록에서 부르는 이름입니다(닉네임 · 사진 대신, 2026-12-11 사용자 결정).
 * 서버 ProfileQueries.HIDDEN_TASTER_NAME(알림 글에 쓰는 이름)과 같아야 합니다.
 */
export const HIDDEN_TASTER_NAME = "임시로 가려진 맛객";

export const HIDDEN_BY_REPORTS_NOTICE = {
  title: "신고가 쌓여 내 프로필이 임시로 가려졌어요.",
  message:
    "다른 맛객에게 내 프로필과 기록이 보이지 않고, 새 기록을 남길 수 없어요. 운영팀이 확인한 뒤 다시 알려 드릴게요.",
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

export type ActivityScope = "LOCAL" | "TRAVEL" | "BOTH";
export type TasteTag = {
  name: string;
  /** 태그 분류. 커뮤니티 모듈 TasteTagGroup과 같은 값이며, 순서·이름·한도는 models/tasteTags.ts에 둡니다. */
  tagGroup: "CUISINE" | "TASTE" | "CAFE" | "TRAVEL" | "MOOD" | "OCCASION" | "VISIT";
  /**
   * 매장 이용(VISIT) 태그의 역할(커뮤니티 TasteTagModels.VisitRole, DB taste_tags.visit_role). 다른 분류는 null입니다.
   * SEEK(찾아가는 이유)는 발견 필터에만, AVOID(피하는 이유)는 피하고 싶은 조건에만, BOTH(사람마다 다름)는 두 곳 모두에 보입니다.
   * 기록하기의 매장 이용은 역할과 관계없이 모두 고릅니다.
   */
  visitRole?: "SEEK" | "AVOID" | "BOTH" | null;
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
