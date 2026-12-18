/** 맛객·취향 태그·구독·알림·신고 API입니다. 프로필·사진 저장은 profile.ts에서 관리합니다. */
import type {
  ActiveSubscription,
  ActivityScope,
  IncomingSubscriptions,
  ModerationStatus,
  NotificationFeed,
  NotificationSettings,
  SubscribeResult,
  TagRequest,
  TagRequestInput,
  TasterReportReason,
} from "../models/community";
import type { Taster } from "../models/place";
import type { TrustLevel } from "../models/trust";
import { communityRequest as request } from "./communityRequest";
import { API_BASE_URL, publicApiRequest } from "./http";
import { LIST_RULES } from "../models/appRules";

type TasterResponse = {
  tasterId: string;
  tasterName: string;
  avatar: string | null;
  avatarVariant: number;
  profileCoverUrls: string[];
  activityScope: ActivityScope;
  activityRegions: string[];
  intro: string | null;
  subscriberCount: number;
  profileTags: string[];
  /** 나와의 취향 일치율(0~100). 내가 고른 취향 태그가 없어 비교할 수 없으면 null(서버 TasterView.matchScore) */
  matchScore: number | null;
  trustScore: number | null;
  trustLevel: TrustLevel | null;
};

export async function getTasters(accessToken: string): Promise<Taster[]> {
  const response = await request<TasterResponse[]>("/tasters", accessToken);
  return response.map(toTaster);
}

/**
 * 로그인 없이 보는 맛객 프로필입니다(공유 링크 둘러보기, 서버 /api/v1/public/tasters?ids=). 서버는 한 번에 정해 둔 수까지만 받으므로
 * (shared/app-rules.json) 그만큼씩 나눠 묻습니다. 기록한 맛객이 많은 맛집도 작성자 사진이 모두 보이게 하려는 것입니다. 모양은
 * getTasters와 같고 보는 사람 기준 값(취향 %·신뢰)은 비어 옵니다. 프로필이 없거나 가려진 맛객은 빠집니다.
 */
export async function getPublicTasters(tasterIds: string[]): Promise<Taster[]> {
  const unique = [...new Set(tasterIds)];
  const chunks: string[][] = [];
  for (let start = 0; start < unique.length; start += LIST_RULES.publicTastersMax) {
    chunks.push(unique.slice(start, start + LIST_RULES.publicTastersMax));
  }
  const responses = await Promise.all(
    chunks.map((chunk) =>
      publicApiRequest<TasterResponse[]>(
        `${API_BASE_URL}/v1/public/tasters?ids=${chunk.map(encodeURIComponent).join(",")}`,
        { errorMessage: "맛객 정보를 불러오지 못했어요." },
      ),
    ),
  );
  return responses.flat().map(toTaster);
}

/** 맛객 응답을 화면용 맛객으로 바꿉니다(로그인한 목록과 공개 둘러보기가 같이 씀). */
function toTaster(taster: TasterResponse): Taster {
  return {
    tasterId: taster.tasterId,
    tasterName: taster.tasterName,
    avatar: taster.avatar ?? "",
    avatarVariant: taster.avatarVariant,
    profileCoverUrls: taster.profileCoverUrls,
    activityScope: taster.activityScope,
    activityRegions: taster.activityRegions,
    // note는 장소 기록의 한마디 자리라 커뮤니티 프로필에서는 비워 둡니다.
    note: "",
    // 소개를 비운 맛객은 화면이 tasterData.introOf의 기본 문구를 보여 줍니다.
    intro: taster.intro ?? undefined,
    subscriberCount: taster.subscriberCount,
    profileTags: taster.profileTags,
    matchScore: taster.matchScore,
    trustScore: taster.trustScore,
    trustLevel: taster.trustLevel,
  };
}

/** 그 종류의 내 제안 최근 20건(최신순)입니다. 서버가 종류별로 셉니다(TasteTagRequestService.mine). */
export function getMyTagRequests(accessToken: string, requestType: TagRequest["requestType"]): Promise<TagRequest[]> {
  return request(`/taste-tags/requests/mine?type=${requestType}`, accessToken);
}

export function createTagRequest(accessToken: string, input: TagRequestInput): Promise<TagRequest> {
  return request("/taste-tags/requests", accessToken, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getSubscriptions(accessToken: string): Promise<ActiveSubscription[]> {
  return request("/subscriptions", accessToken);
}

/** 무료 구독을 바로 끝냅니다. 유료 구독은 서버가 409로 막으므로 updateSubscriptionRenewal로 해지 예약합니다. */
export async function cancelSubscription(accessToken: string, subscriptionId: string): Promise<void> {
  await request<void>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, accessToken, {
    method: "DELETE",
    errorMessage: "구독을 해지하지 못했어요.",
  });
}

/** 유료 구독의 자동 연장을 끄거나(해지 예약, freeAfterEnd면 끝난 뒤 무료 구독으로 이어 감) 다시 켭니다(해지 예약 취소). */
export async function updateSubscriptionRenewal(
  accessToken: string,
  subscriptionId: string,
  autoRenew: boolean,
  freeAfterEnd: boolean,
): Promise<void> {
  await request<void>(`/subscriptions/${encodeURIComponent(subscriptionId)}/renewal`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ autoRenew, freeAfterEnd }),
    errorMessage: "구독을 바꾸지 못했어요.",
  });
}

/** 나를 구독한 사람 한 묶음입니다. cursor는 앞 묶음의 nextCursor이고, 첫 묶음은 비웁니다(서버 SubscriptionController.subscribers). */
export function getIncomingSubscriptions(accessToken: string, cursor?: string): Promise<IncomingSubscriptions> {
  return request(`/subscriptions/subscribers${cursorQuery(cursor)}`, accessToken);
}

/** 이어 받을 위치를 주소 뒤에 붙입니다. 첫 묶음이면 붙이지 않습니다. */
function cursorQuery(cursor: string | undefined, extra?: URLSearchParams): string {
  const query = new URLSearchParams(extra);
  if (cursor) query.set("cursor", cursor);
  const text = query.toString();
  return text ? `?${text}` : "";
}

export function createSubscription(
  accessToken: string,
  targetAccountId: string,
  subscriptionType: "FREE" | "PAID",
  termMonths: number | null,
  isFreeReplacementConfirmed = false,
): Promise<SubscribeResult> {
  return request("/subscriptions", accessToken, {
    method: "POST",
    body: JSON.stringify({
      targetAccountId,
      subscriptionType,
      termMonths,
      confirmFreeReplacement: isFreeReplacementConfirmed,
    }),
  });
}

/**
 * 알림함 한 묶음입니다. cursor는 앞 묶음의 nextCursor이고, 첫 묶음은 비웁니다. 날짜 띠 수를 기기 자정 기준(utils/dateGroups)과 같게
 * 세도록 기기 시간대를 함께 보냅니다(서버 NotificationController.list).
 */
export function getNotifications(accessToken: string, cursor?: string): Promise<NotificationFeed> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return request(`/notifications${cursorQuery(cursor, new URLSearchParams(zone ? { zone } : {}))}`, accessToken);
}

/** 안 읽은 알림 수만 받습니다(서버 NotificationController.unreadCount). 알림함 밖에서 종 아이콘 점을 갱신할 때 씁니다. */
export function getUnreadNotificationCount(accessToken: string): Promise<{ unreadCount: number }> {
  return request("/notifications/unread-count", accessToken);
}

export function getNotificationSettings(accessToken: string): Promise<NotificationSettings> {
  return request("/notifications/settings", accessToken);
}

export function updateNotificationSettings(
  accessToken: string,
  settings: NotificationSettings,
): Promise<NotificationSettings> {
  return request("/notifications/settings", accessToken, { method: "PUT", body: JSON.stringify(settings) });
}

async function updateNotification(accessToken: string, path: string, method: "PUT" | "DELETE"): Promise<void> {
  await request<void>(path, accessToken, { method, errorMessage: "알림을 변경하지 못했어요." });
}

export function markNotificationRead(accessToken: string, id: string): Promise<void> {
  return updateNotification(accessToken, `/notifications/${encodeURIComponent(id)}/read`, "PUT");
}

export function markAllNotificationsRead(accessToken: string): Promise<void> {
  return updateNotification(accessToken, "/notifications/read-all", "PUT");
}

export function markPassiveNotificationsRead(accessToken: string): Promise<void> {
  return updateNotification(accessToken, "/notifications/read-passive", "PUT");
}

export function deleteNotification(accessToken: string, id: string): Promise<void> {
  return updateNotification(accessToken, `/notifications/${encodeURIComponent(id)}`, "DELETE");
}

export function deleteAllNotifications(accessToken: string): Promise<void> {
  return updateNotification(accessToken, "/notifications/all", "DELETE");
}

/**
 * 맛객을 신고합니다. 기록에서 신고했으면 그 장소 ID(placeId)를 함께 보냅니다. 설명은 꼭 적어야 합니다(화면이 먼저 막음).
 * 확인 전인 신고가 이미 있으면 409(ApiError)로 답합니다.
 */
export async function reportTaster(
  accessToken: string,
  tasterId: string,
  reason: TasterReportReason,
  memo: string,
  placeId?: string,
): Promise<void> {
  await request<void>(`/tasters/${encodeURIComponent(tasterId)}/reports`, accessToken, {
    method: "POST",
    body: JSON.stringify({ reason, memo: memo.trim(), placeId: placeId ?? null }),
    errorMessage: "신고를 보내지 못했어요.",
  });
}

/** 내가 신고했고 아직 확인 전인 맛객 ID입니다. 이 맛객의 신고 버튼은 막습니다. */
export function getMyReportedTasters(accessToken: string): Promise<string[]> {
  return request("/users/me/taster-reports", accessToken, { errorMessage: "신고 내역을 불러오지 못했어요." });
}

/** 신고로 가려진 내 상태(받은 신고 요약·이의 신청)입니다. 나 탭이 내 프로필이 가려졌을 때만 부릅니다. */
export function getMyModeration(accessToken: string): Promise<ModerationStatus> {
  return request("/users/me/moderation", accessToken, { errorMessage: "가려진 상태를 불러오지 못했어요." });
}

/** 이의 신청을 보냅니다. 이미 확인 중이거나 다시 신청할 때가 아니면 409(ApiError)로 답합니다. */
export async function sendAppeal(accessToken: string, message: string): Promise<void> {
  await request<void>("/users/me/appeals", accessToken, {
    method: "POST",
    body: JSON.stringify({ message: message.trim() }),
    errorMessage: "이의 신청을 보내지 못했어요.",
  });
}
