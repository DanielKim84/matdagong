/** 맛객·취향 태그·구독·알림·신고 API입니다. 프로필·사진 저장은 profile.ts에서 관리합니다. */
import type { FoodFocus } from "../models/tasteTags";
import type {
  ActiveSubscription,
  ActivityScope,
  BrowseSort,
  BlockedTaster,
  IncomingSubscriptions,
  ModerationStatus,
  NotificationFeed,
  NotificationSettings,
  SubscribeResult,
  SubscriptionMarks,
  SubscriptionPage,
  TagRequest,
  TagRequestInput,
  TasterKind,
  TasterReportReason,
  TasterScope,
  TasterSubscription,
  SubscriptionFilter,
} from "../models/community";
import type { Taster } from "../models/place";
import type { TrustLevel } from "../models/trust";
import { communityRequest as request } from "./communityRequest";
import { API_BASE_URL, publicApiRequest } from "./http";
import type { CursorPage } from "../utils/cursorPage";
import { LIST_RULES } from "../models/appRules";
import { deviceTimeZone } from "../utils/dateGroups";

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
  /** 공개 기록 수(피하고 싶은 조건으로 빠지는 장소의 기록은 뺀 수, 서버 TasterView.recordCount) */
  recordCount: number;
  kind: TasterKind | null;
  scopeRecordCount: number | null;
  /** 나와의 취향 일치율(0~100). 내가 고른 취향 태그가 없어 비교할 수 없으면 null(서버 TasterView.matchScore) */
  matchScore: number | null;
  trustScore: number | null;
  trustLevel: TrustLevel | null;
};

/** 활동 지역 한 곳을 주소·다른 활동 지역과 견줄 모양입니다(서버 TasterModels.AreaRequest, models/region areaMatchOf가 만듦). */
export type AreaMatch = { sidoNames: string[]; parts: string[] };

/**
 * 맛객 탭 둘러보기·검색 조건입니다(서버 TasterModels.BrowseRequest). query가 있으면 검색이고 다른 조건은 서버가 보지 않습니다.
 * latitude·longitude는 내 주변, areas는 내 지역일 때만 보냅니다. cursor는 앞 묶음의 nextCursor이고 첫 묶음은 비웁니다.
 */
export type TasterBrowseQuery = {
  sort: BrowseSort;
  focus: FoodFocus;
  scope: TasterScope;
  subscription: SubscriptionFilter;
  query?: string;
  latitude?: number;
  longitude?: number;
  areas?: AreaMatch[];
  /** true면 취향 태그가 겹치거나(취향 % > 0) 믿고 가는 맛객만 받습니다(서버가 거름). 피드 "이런 맛객은 어때요?"가 씁니다. */
  tasteOrTrustOnly?: boolean;
  cursor?: string;
};

/**
 * 맛객 탭 한 묶음입니다(서버가 조건대로 거르고 줄 세워 20명씩, TasterModels.BrowsePage). totalCount는 조건에 드는 맛객 전체 수
 * ("검색 결과 N명"), hasTravelers는 여행·드라이브 맛객이 있는지(없으면 지역 고르기에서 그 항목을 숨김), featured는 큰 "추천 맛객"
 * 카드에 둘 한 명(같은 조건에서 아직 구독하지 않은 맛객 가운데 맨 앞, 둘러보기 첫 묶음에만 오고 없으면 null)입니다.
 */
type TasterBrowsePage = {
  items: Taster[];
  nextCursor: string | null;
  totalCount: number;
  hasTravelers: boolean;
  featured: Taster | null;
};

/** 맛객 탭 둘러보기·검색 한 묶음을 받습니다(서버 TasterController.browse). 조회만 하지만 내 위치·활동 지역을 본문으로 보냅니다. */
export async function getTasterBrowse(
  accessToken: string,
  query: TasterBrowseQuery,
  signal?: AbortSignal,
): Promise<TasterBrowsePage> {
  const page = await request<
    Omit<TasterBrowsePage, "items" | "featured"> & { items: TasterResponse[]; featured: TasterResponse | null }
  >("/tasters/browse", accessToken, {
    method: "POST",
    body: JSON.stringify(query),
    signal,
    errorMessage: "맛객을 불러오지 못했어요.",
  });
  return { ...page, items: page.items.map(toTaster), featured: page.featured ? toTaster(page.featured) : null };
}

/**
 * 화면에 보이는 맛객(기록 작성자·구독한 맛객·나를 구독한 사람)의 프로필만 받습니다(서버 GET /tasters?ids=). 서버는 한 번에 정해 둔
 * 수까지만 받으므로(shared/app-rules.json list.tasterIdsMax) 그만큼씩 나눠 묻습니다. 프로필이 없거나 가려진 맛객은 빠집니다.
 */
export function getTastersByIds(accessToken: string, tasterIds: string[]): Promise<Taster[]> {
  return inChunks(tasterIds, (ids) => request<TasterResponse[]>(`/tasters?ids=${ids}`, accessToken));
}

/** 맛객 프로필 한 명입니다(서버 GET /tasters/{id}). 없거나 가려졌으면 404(ApiError)입니다. */
export async function getTaster(accessToken: string, tasterId: string): Promise<Taster> {
  return toTaster(
    await request<TasterResponse>(`/tasters/${encodeURIComponent(tasterId)}`, accessToken, {
      errorMessage: "맛객 정보를 불러오지 못했어요.",
    }),
  );
}

/**
 * 로그인 없이 보는 맛객 프로필입니다(공유 링크 둘러보기, 서버 /api/v1/public/tasters?ids=). 모양은 getTastersByIds와 같고 보는 사람
 * 기준 값(취향 %·신뢰)은 비어 옵니다. 기록한 맛객이 많은 맛집도 작성자 사진이 모두 보이게 같은 수씩 나눠 묻습니다.
 */
export function getPublicTasters(tasterIds: string[]): Promise<Taster[]> {
  return inChunks(tasterIds, (ids) =>
    publicApiRequest<TasterResponse[]>(`${API_BASE_URL}/v1/public/tasters?ids=${ids}`, {
      errorMessage: "맛객 정보를 불러오지 못했어요.",
    }),
  );
}

/** 같은 ID를 한 번만, 서버가 한 번에 받는 수(list.tasterIdsMax)씩 나눠 묻고 받은 순서대로 잇습니다. */
async function inChunks(
  tasterIds: string[],
  fetchChunk: (ids: string) => Promise<TasterResponse[]>,
): Promise<Taster[]> {
  const unique = [...new Set(tasterIds)];
  const chunks: string[][] = [];
  for (let start = 0; start < unique.length; start += LIST_RULES.tasterIdsMax) {
    chunks.push(unique.slice(start, start + LIST_RULES.tasterIdsMax));
  }
  const responses = await Promise.all(chunks.map((chunk) => fetchChunk(chunk.map(encodeURIComponent).join(","))));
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
    publicRecordCount: taster.recordCount,
    kind: taster.kind,
    scopeRecordCount: taster.scopeRecordCount,
    matchScore: taster.matchScore,
    trustScore: taster.trustScore,
    trustLevel: taster.trustLevel,
  };
}

/** 그 종류의 내 제안 최근 20건(최신순)입니다. 서버가 종류별로 셉니다(TasteTagRequestService.mine). */
export function getMyTagRequests(accessToken: string, requestType: TagRequest["requestType"]): Promise<TagRequest[]> {
  return request(`/taste-tags/requests/mine?type=${requestType}`, accessToken);
}

/** 취향 태그 제안을 보냅니다(관리자가 검토, 서버 TagRequestController). */
export function createTagRequest(accessToken: string, input: TagRequestInput): Promise<TagRequest> {
  return request("/taste-tags/requests", accessToken, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** "구독 중인지" 표시용 내 구독 ID 묶음입니다(서버 SubscriptionController.marks). 로그인할 때 한 번 받습니다(app/useCommunity). */
export function getSubscriptionMarks(accessToken: string): Promise<SubscriptionMarks> {
  return request("/subscriptions/marks", accessToken, { errorMessage: "구독 정보를 불러오지 못했어요." });
}

/**
 * 구독 관리 목록 한 묶음입니다(서버가 거르고 줄 세워 20명씩, SubscriptionController.subscriptions). type이 null이면 모든 종류,
 * cursor는 앞 묶음의 nextCursor이고 첫 묶음은 null입니다.
 */
export function getSubscriptionPage(
  accessToken: string,
  type: ActiveSubscription["subscriptionType"] | null,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<SubscriptionPage> {
  return request(
    `/subscriptions${cursorQuery(cursor ?? undefined, new URLSearchParams(type ? { type } : {}))}`,
    accessToken,
    {
      signal,
      errorMessage: "구독 정보를 불러오지 못했어요.",
    },
  );
}

/** 맛객 한 명에 대한 내 구독과 무료 자리 둘입니다(서버 SubscriptionController.ofTaster). */
export function getTasterSubscription(accessToken: string, tasterId: string): Promise<TasterSubscription> {
  return request(`/subscriptions/tasters/${encodeURIComponent(tasterId)}`, accessToken, {
    errorMessage: "구독 정보를 불러오지 못했어요.",
  });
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

/**
 * 맛객을 구독합니다(무료 · 유료, 유료면 기간 termMonths). isFreeReplacementConfirmed는 이미 다른 맛객을 무료 구독 중일 때 그 구독을
 * 끝내고 이 맛객으로 바꾸는 데 사용자가 동의했는지입니다(서버 SubscribeRequest.confirmFreeReplacement).
 */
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
  const zone = deviceTimeZone();
  return request(`/notifications${cursorQuery(cursor, new URLSearchParams(zone ? { zone } : {}))}`, accessToken);
}

/** 안 읽은 알림 수만 받습니다(서버 NotificationController.unreadCount). 알림함 밖에서 종 아이콘 점을 갱신할 때 씁니다. */
export function getUnreadNotificationCount(accessToken: string): Promise<{ unreadCount: number }> {
  return request("/notifications/unread-count", accessToken);
}

/** 알림 종류별 받기 여부입니다(설정 › 알림 설정). */
export function getNotificationSettings(accessToken: string): Promise<NotificationSettings> {
  return request("/notifications/settings", accessToken);
}

/** 알림 설정을 통째로 저장하고 저장된 값을 돌려받습니다. */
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

/** 알림함을 열면 눌러 볼 것이 없는 알림(안내형)만 읽음으로 바꿉니다. 눌러서 가는 알림은 누를 때 읽음이 됩니다. */
export function markPassiveNotificationsRead(accessToken: string): Promise<void> {
  return updateNotification(accessToken, "/notifications/read-passive", "PUT");
}

export function deleteNotification(accessToken: string, id: string): Promise<void> {
  return updateNotification(accessToken, `/notifications/${encodeURIComponent(id)}`, "DELETE");
}

/** 알림함의 알림을 모두 지웁니다("전체 지우기"). */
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

/**
 * 맛객을 차단합니다(서버 TasterBlockService): 내 화면에서 그 맛객과 기록이 빠지고, 서로의 구독이 끊기며, 그 맛객은 나를 다시
 * 구독하지 못합니다. 이미 차단한 맛객이어도 성공합니다.
 */
export async function blockTaster(accessToken: string, tasterId: string): Promise<void> {
  await request<void>(`/tasters/${encodeURIComponent(tasterId)}/block`, accessToken, {
    method: "PUT",
    errorMessage: "차단하지 못했어요.",
  });
}

/** 차단을 풉니다. 끊긴 구독은 되살아나지 않습니다. */
export async function unblockTaster(accessToken: string, tasterId: string): Promise<void> {
  await request<void>(`/tasters/${encodeURIComponent(tasterId)}/block`, accessToken, {
    method: "DELETE",
    errorMessage: "차단을 풀지 못했어요.",
  });
}

/** 내가 차단한 맛객 한 묶음입니다(최근에 차단한 맛객부터 20명씩). cursor는 앞 묶음의 nextCursor입니다. */
export function getBlockedTasters(accessToken: string, cursor?: string): Promise<CursorPage<BlockedTaster>> {
  return request(`/users/me/blocked-tasters${cursorQuery(cursor)}`, accessToken, {
    errorMessage: "차단한 맛객을 불러오지 못했어요.",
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
