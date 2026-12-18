/** 장소 모듈(맛집 목록·내 기록·빠른 저장·하트·다녀온 곳·별로였던 곳) API 요청입니다. */
import {
  KAKAO_PROVIDER_CODE,
  type NewPlace,
  type Place,
  type RecentPlaces,
  type RecordVisibility,
  type Taster,
} from "../models/place";
import { retryLaterMessage } from "../utils/errorMessage";
import { kakaoPlaceAddress, kakaoPlaceCoordinates, type Coordinates } from "../utils/geo";
import { API_BASE_URL, ApiError, apiRequest, publicApiRequest, type ApiRequestOptions } from "./http";

/** 빠른 저장처럼 나 탭 숫자가 바뀌는 저장을 마친 뒤 window에 알리는 이벤트입니다. */
export const MY_ACTIVITY_CHANGED_EVENT = "matdagong:my-activity-changed";

export type QuickPlaceDraft = {
  providerCode: string;
  providerPlaceId: string;
  placeName: string;
  category: string | null;
  address: string;
  latitude: number;
  longitude: number;
  providerPhone: string | null;
  providerUrl: string | null;
  roadAddress: string | null;
  lotAddress: string | null;
  savedAt: string;
  /** 저장할 때 함께 만든 맛다공 장소 ID. 빠른 기록을 별로였어요로 바꿀 때 씁니다(장소 모듈 QuickPlaceDraftView.placeId). */
  placeId: string | null;
};

/** 기록 응답(서버 TasterRecordView)입니다. 작성자 사진·캐릭터와 커뮤니티 프로필 값은 담겨 있지 않습니다. */
export type TasterRecordResponse = Pick<
  Taster,
  | "tasterId"
  | "tasterName"
  | "note"
  | "menus"
  | "photos"
  | "tags"
  | "tagGroups"
  | "visitConditions"
  | "visibility"
  | "editedAt"
  | "partial"
> & { recordedAt: string };
/** 장소 응답(서버 PlaceView)입니다. */
type PlaceResponse = Omit<Place, "tasters"> & { tasters: TasterRecordResponse[] };

/**
 * 장소 응답을 화면용 장소로 바꿉니다. 작성자 사진은 빈 값·1번 캐릭터로 두고 app/enrichPlaces가 커뮤니티 프로필로 채웁니다.
 * 프로필을 찾지 못한 맛객은 이 기본값 그대로 기본 캐릭터로 보입니다.
 */
function toPlace(response: PlaceResponse): Place {
  return { ...response, tasters: response.tasters.map((record) => ({ ...record, avatar: "", avatarVariant: 1 })) };
}

/**
 * 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객 기록 자리에 다시 받은 전체 기록을 넣습니다. 작성자 사진 같은 화면 값은
 * app/enrichPlaces가 다시 채우므로 기존 값을 그대로 둡니다. 다른 장소의 응답이면 그대로 돌려줍니다.
 */
export function withFullRecord(place: Place, placeId: string, record: TasterRecordResponse): Place {
  if (place.id !== placeId) return place;
  return {
    ...place,
    tasters: place.tasters.map((taster) =>
      taster.tasterId === record.tasterId ? { ...taster, ...record, partial: false } : taster,
    ),
  };
}

async function requestPlace(path: string, accessToken: string, init?: ApiRequestOptions): Promise<Place> {
  return toPlace(await request<PlaceResponse>(path, accessToken, init));
}

async function requestPlaces(path: string, accessToken: string, init?: ApiRequestOptions): Promise<Place[]> {
  return (await request<PlaceResponse[]>(path, accessToken, init)).map(toPlace);
}

/** 빠른 저장을 등록 화면이 쓰는 카카오 검색 결과 형식으로 바꿉니다. */
export function kakaoPlaceFromQuickDraft(draft: QuickPlaceDraft): KakaoPlaceResult {
  return {
    id: draft.providerPlaceId,
    place_name: draft.placeName,
    category_name: draft.category ?? "",
    phone: draft.providerPhone ?? "",
    // 도로명 주소가 없는 가게에 지번 주소를 도로명 자리로 넣지 않습니다(대표 주소는 kakaoPlaceAddress가 고름).
    address_name: draft.lotAddress ?? draft.address,
    road_address_name: draft.roadAddress ?? "",
    x: String(draft.longitude),
    y: String(draft.latitude),
    place_url: draft.providerUrl ?? "",
  };
}

/** 카카오 장소인 맛집을 등록 화면의 선택 장소 형식으로 바꿉니다. 다른 제공처 장소면 null입니다. */
export function kakaoPlaceFromPlace(place: Place): KakaoPlaceResult | null {
  if (place.providerCode !== KAKAO_PROVIDER_CODE) return null;
  return {
    id: place.providerPlaceId,
    place_name: place.name,
    category_name: place.category,
    phone: place.providerPhone ?? "",
    address_name: place.lotAddress ?? place.address,
    road_address_name: place.roadAddress ?? "",
    x: String(place.longitude),
    y: String(place.latitude),
    place_url: place.providerUrl ?? "",
  };
}

/** 발견 지도에 지금 보이는 범위입니다(위도 south~north, 경도 west~east). */
export type MapArea = { south: number; west: number; north: number; east: number };

/**
 * 발견 지도·목록의 장소입니다(서버 PlaceQueryService.search). 검색어가 있으면 지역과 상관없이 찾고, 없으면 area 안만 받습니다.
 * 둘 다 없으면 서버가 빈 목록을 줍니다(모든 장소를 한 번에 받지 않음). 검색어·지도가 바뀌면 이전 요청을 취소해 늦게 도착한
 * 응답이 최신 결과를 덮지 않게 합니다.
 */
export function getPlaces(
  accessToken: string,
  search: string,
  area: MapArea | null,
  signal?: AbortSignal,
): Promise<Place[]> {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  else if (area) Object.entries(area).forEach(([key, value]) => params.set(key, value.toFixed(6)));
  const query = params.toString();
  return requestPlaces(query ? `?${query}` : "", accessToken, {
    signal,
    errorMessage: retryLaterMessage("맛집을 불러오지 못했어요."),
  });
}

/** 피드 카드 하나: 장소(공개 기록 전부)와 카드에 쓸 기록의 맛객 ID입니다(서버 PlaceModels.FeedItem). */
export type FeedItem = { place: Place; tasterId: string };
/** 피드 한 묶음입니다. nextBefore가 null이면 더 받을 기록이 없습니다. */
type FeedPage = { items: FeedItem[]; nextBefore: string | null };

/**
 * 다른 맛객의 공개 기록을 최신순으로 한 묶음 받습니다(서버 PlaceBrowseService.feed). tasterIds가 있으면 그 맛객들만(구독 탭·스토리),
 * since가 있으면 그 뒤 기록만(스토리 기간), before는 앞 묶음의 nextBefore입니다. 구독 목록이 길 수 있어 POST로 보냅니다(조회만 함).
 */
export async function getFeedPage(
  accessToken: string,
  feedRequest: { tasterIds?: string[]; before?: string | null; limit: number },
  signal?: AbortSignal,
): Promise<FeedPage> {
  const page = await request<{ items: { place: PlaceResponse; tasterId: string }[]; nextBefore: string | null }>(
    "/feed",
    accessToken,
    { method: "POST", body: JSON.stringify(feedRequest), signal, errorMessage: "피드를 불러오지 못했어요." },
  );
  return {
    items: page.items.map((item) => ({ place: toPlace(item.place), tasterId: item.tasterId })),
    nextBefore: page.nextBefore,
  };
}

/**
 * 구독한 맛객 스토리 재료입니다(서버 PlaceBrowseService.stories): 맛객마다 since 뒤 공개 기록과, 기간과 상관없이 가장 최근 몇 개입니다.
 */
export async function getStoryItems(
  accessToken: string,
  tasterIds: string[],
  since: string,
  signal?: AbortSignal,
): Promise<FeedItem[]> {
  const items = await request<{ place: PlaceResponse; tasterId: string }[]>("/stories", accessToken, {
    method: "POST",
    body: JSON.stringify({ tasterIds, since }),
    signal,
    errorMessage: "스토리를 불러오지 못했어요.",
  });
  return items.map((item) => ({ place: toPlace(item.place), tasterId: item.tasterId }));
}

/** 그 맛객이 공개로 기록한 장소입니다(맛객 프로필·추천 맛객 미리 보기, 서버 PlaceBrowseService.byTaster). */
export function getTasterPlaces(accessToken: string, tasterId: string, signal?: AbortSignal): Promise<Place[]> {
  return requestPlaces(`/tasters/${encodeURIComponent(tasterId)}`, accessToken, {
    signal,
    errorMessage: "맛객 기록을 불러오지 못했어요.",
  });
}

/** 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소입니다(내 지도·별로였던 곳, 서버 PlaceBrowseService.marked). */
export function getMarkedPlaces(accessToken: string): Promise<Place[]> {
  return requestPlaces("/marked", accessToken);
}

/**
 * 맛객 한 명의 공개 기록 숫자입니다(서버 PlaceModels.TasterRecordStats). recordCount는 "기록 N곳", cafeCount는 분야 정하기,
 * nearbyCount·areaCount는 맛객 탭 내 주변·내 지역(요청에 위치·지역을 넣었을 때만 셈)입니다.
 */
export type TasterRecordStats = {
  tasterId: string;
  recordCount: number;
  cafeCount: number;
  nearbyCount: number;
  areaCount: number;
};

/** 활동 지역 한 곳을 주소와 견줄 모양입니다(서버 PlaceModels.AreaMatch, models/region areaMatchOf가 만듦). */
export type AreaMatch = { sidoNames: string[]; parts: string[] };

/** 맛객별 공개 기록 숫자를 서버에서 받습니다(서버 PlaceBrowseService.tasterStats). 조회만 하지만 지역 목록을 본문으로 보냅니다. */
export function getTasterStats(
  accessToken: string,
  scope: { latitude?: number; longitude?: number; areas?: AreaMatch[] } = {},
  signal?: AbortSignal,
): Promise<TasterRecordStats[]> {
  return request<TasterRecordStats[]>("/taster-stats", accessToken, {
    method: "POST",
    body: JSON.stringify(scope),
    signal,
    errorMessage: "맛객 정보를 불러오지 못했어요.",
  });
}

export function getPlace(accessToken: string, id: string): Promise<Place> {
  return requestPlace(`/${encodeURIComponent(id)}`, accessToken, { errorMessage: "맛집 정보를 불러오지 못했어요." });
}

/** 맛집 상세에서 메뉴·태그를 빼고 받은(partial) 맛객 한 명의 전체 기록입니다(서버 PlaceController.getRecord). */
export function getPlaceRecord(accessToken: string, placeId: string, tasterId: string): Promise<TasterRecordResponse> {
  return request<TasterRecordResponse>(
    `/${encodeURIComponent(placeId)}/records/${encodeURIComponent(tasterId)}`,
    accessToken,
    { errorMessage: "맛객 기록을 불러오지 못했어요." },
  );
}

/** 로그인 없이 보는 맛집 상세의 getPlaceRecord입니다(공개 기록만, 서버 PublicPlaceController.getRecord). */
export function getPublicPlaceRecord(placeId: string, tasterId: string): Promise<TasterRecordResponse> {
  return publicApiRequest<TasterRecordResponse>(
    `${API_BASE_URL}/v1/public/places/${encodeURIComponent(placeId)}/records/${encodeURIComponent(tasterId)}`,
    { errorMessage: "맛객 기록을 불러오지 못했어요." },
  );
}

/**
 * 로그인 없이 보는 맛집 상세입니다(공유 링크 둘러보기, 서버 /api/v1/public/places/{id}). 응답 모양은 getPlace와 같고,
 * 공개 기록만 담기며 보는 사람의 하트·다녀온 곳 같은 내 정보는 없습니다. 볼 수 있는 공개 기록이 없으면 404입니다.
 */
export async function getPublicPlace(id: string): Promise<Place> {
  return toPlace(
    await publicApiRequest<PlaceResponse>(`${API_BASE_URL}/v1/public/places/${encodeURIComponent(id)}`, {
      errorMessage: "맛집 정보를 불러오지 못했어요.",
    }),
  );
}

/** 로그인 없이 보는 맛객의 공개 기록 장소입니다(공유 링크로 연 맛객 프로필, 서버 /api/v1/public/places/tasters/{id}). */
export async function getPublicTasterPlaces(tasterId: string, signal?: AbortSignal): Promise<Place[]> {
  const places = await publicApiRequest<PlaceResponse[]>(
    `${API_BASE_URL}/v1/public/places/tasters/${encodeURIComponent(tasterId)}`,
    { signal, errorMessage: "맛객 기록을 불러오지 못했어요." },
  );
  return places.map(toPlace);
}

/**
 * 카카오 검색에서 고른 가게가 이미 맛다공에 있으면 그 장소를 돌려줍니다(다른 맛객 기록이 보이는 상세로 열기 위해).
 * 맛다공에 없는 가게(404)면 null입니다. 서버 PlaceController.getByProvider.
 */
export async function findKakaoPlace(accessToken: string, kakaoPlaceId: string): Promise<Place | null> {
  try {
    return await requestPlace(`/providers/${KAKAO_PROVIDER_CODE}/${encodeURIComponent(kakaoPlaceId)}`, accessToken);
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404) return null;
    throw cause;
  }
}

/** 장소 API도 공통 요청 도구를 거쳐 로그인 만료와 오류 메시지를 다른 화면과 같게 처리합니다. */
function request<T>(path: string, accessToken: string, init: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>(`${API_BASE_URL}/v1/places${path}`, accessToken, {
    errorMessage: "맛집 정보를 처리하지 못했어요.",
    ...init,
  });
}

export function getMyPlaceRecords(accessToken: string): Promise<Place[]> {
  return requestPlaces("/records/mine", accessToken);
}

/**
 * 최근 본 곳(최근 15일, 마지막으로 본 순서)과 장소마다 마지막으로 본 시각입니다. 최근 본 곳 화면이 날짜 띠로 나눌 때 씁니다.
 * 서버 응답은 장소 모듈 RecentPlaceModels.RecentPlaceView(viewedAt, place) 목록입니다.
 */
export async function getRecentPlaces(accessToken: string): Promise<RecentPlaces> {
  const items = await request<{ viewedAt: string; place: PlaceResponse }[]>("/recent", accessToken);
  return {
    places: items.map((item) => toPlace(item.place)),
    viewedAt: Object.fromEntries(items.map((item) => [item.place.id, item.viewedAt])),
  };
}

export function rememberRecentPlace(accessToken: string, placeId: string): Promise<void> {
  return request("/recent", accessToken, { method: "POST", body: JSON.stringify({ placeId }) });
}

export function getQuickPlaceDrafts(accessToken: string): Promise<QuickPlaceDraft[]> {
  return request("/drafts", accessToken);
}

/** 빠른 저장과 가볼 곳 저장이 함께 보내는 카카오 가게 기본 정보입니다. */
function kakaoPlaceBody(place: KakaoPlaceResult) {
  return {
    providerCode: KAKAO_PROVIDER_CODE,
    providerPlaceId: place.id,
    placeName: place.place_name,
    category: place.category_name,
    address: kakaoPlaceAddress(place),
    roadAddress: place.road_address_name || null,
    lotAddress: place.address_name || null,
    ...kakaoPlaceCoordinates(place),
    providerPhone: place.phone || null,
    providerUrl: place.place_url || null,
  };
}

/** 가게에서 빠른 저장을 합니다. deviceLocation은 지금 기기 위치로, 장소 모듈이 가게와 VISIT_RADIUS_METERS 안인지 다시 확인합니다. */
export function saveQuickPlaceDraft(
  accessToken: string,
  place: KakaoPlaceResult,
  deviceLocation: Coordinates | null,
): Promise<void> {
  // 서버는 204로 답합니다. 저장한 뒤 목록은 MY_ACTIVITY_CHANGED_EVENT로 다시 읽습니다.
  return request("/drafts", accessToken, {
    method: "POST",
    body: JSON.stringify({ ...kakaoPlaceBody(place), deviceLocation }),
  });
}

/**
 * 카카오에서 검색한 가게를 가볼 곳(가 보고 싶어요 하트)으로 저장합니다. 지역·방문과 상관없이 저장되고, 저장된 가게를 돌려줍니다.
 * 이미 하트했거나 내 기록이 있는 가게면 하트는 그대로 둡니다.
 */
export function saveWishPlace(accessToken: string, place: KakaoPlaceResult): Promise<Place> {
  return requestPlace("/wishes", accessToken, {
    method: "POST",
    // 장소 행을 새로 만들 수 있어 분류가 비면 기록과 같은 기본값(음식점)을 넣습니다.
    body: JSON.stringify({ ...kakaoPlaceBody(place), category: place.category_name || "음식점" }),
    errorMessage: "가볼 곳으로 저장하지 못했어요.",
  });
}

export function deleteQuickPlaceDraft(
  accessToken: string,
  providerPlaceId: string,
  providerCode: string,
): Promise<void> {
  return request(
    `/drafts/${encodeURIComponent(providerPlaceId)}?providerCode=${encodeURIComponent(providerCode)}`,
    accessToken,
    { method: "DELETE" },
  );
}

/**
 * 새 기록·수정을 장소 모듈 CreatePlaceRecordRequest 본문으로 바꿉니다. 하트한 곳을 기록해도 같은 본문이고, 서버가
 * 그 장소의 하트·별로였던 곳 표시를 지웁니다.
 */
function placeRecordBody(place: NewPlace) {
  return {
    providerCode: place.providerCode,
    providerPlaceId: place.providerPlaceId,
    placeName: place.name,
    category: place.category,
    address: place.address,
    roadAddress: place.roadAddress ?? null,
    lotAddress: place.lotAddress ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
    providerPhone: place.providerPhone ?? null,
    providerUrl: place.providerUrl ?? null,
    reason: place.reason,
    visibility: place.visibility,
    menus: place.menus,
    tags: place.tags,
    visitConditions: place.visitConditions,
    photos: place.photos,
    deviceLocation: place.deviceLocation ?? null,
  };
}

/**
 * 기록을 저장합니다. 새 기록(POST)은 같은 가게에 내 기록이 이미 있으면 409, 고치기(PUT)는 내 기록이 없으면 404입니다
 * (서버 PlaceRecordService.createRecord · updateRecord).
 */
export function savePlaceRecord(accessToken: string, place: NewPlace, isEditing: boolean): Promise<Place> {
  return requestPlace("/records", accessToken, {
    method: isEditing ? "PUT" : "POST",
    body: JSON.stringify(placeRecordBody(place)),
  });
}

/** 내 기록 여러 곳을 한 번에 공개하거나 나만 보기로 바꿉니다. changed는 실제로 바뀐 기록 수입니다. */
export function changeRecordVisibility(
  accessToken: string,
  placeIds: string[],
  visibility: RecordVisibility,
): Promise<{ changed: number }> {
  return request("/records/visibility", accessToken, {
    method: "PUT",
    body: JSON.stringify({ placeIds, visibility }),
  });
}

/** 이 장소의 내 기록을 지웁니다. 사진·메뉴·태그까지 함께 지워지고 되돌릴 수 없습니다. */
export function deleteMyPlaceRecord(accessToken: string, placeId: string): Promise<void> {
  return request(`/records/${encodeURIComponent(placeId)}`, accessToken, {
    method: "DELETE",
    errorMessage: "기록을 지우지 못했어요.",
  });
}

/** 맛집 정보 제보 이유입니다. 장소 모듈 PlaceReportReason과 같습니다. */
export type PlaceReportReason =
  | "CLOSED"
  | "MOVED"
  | "WRONG_NAME"
  | "WRONG_ADDRESS"
  | "WRONG_PHONE"
  | "WRONG_LOCATION"
  | "MENU_CHANGED"
  | "WRONG_PRICE"
  | "OTHER";

/**
 * 맛집 정보 제보를 보냅니다(PlaceReportService). 기본 정보는 관리자가 확인하고, 메뉴·가격(MENU_CHANGED·WRONG_PRICE)은
 * tasterId(대표 메뉴를 남긴 맛객)에게 바로 알립니다. duplicate는 같은 제보가 이미 있었다는 뜻이고(메뉴·가격은 이미 그 맛객에게
 * 알림), memoUpdated는 그 제보의 설명을 이번에 적은 것으로 바꿨다는 뜻입니다.
 */
export function reportPlace(
  accessToken: string,
  placeId: string,
  reason: PlaceReportReason,
  memo: string,
  tasterId: string | null,
): Promise<{ duplicate: boolean; memoUpdated: boolean }> {
  return request(`/${encodeURIComponent(placeId)}/reports`, accessToken, {
    method: "POST",
    body: JSON.stringify({ reason, memo: memo.trim() || null, tasterId }),
    errorMessage: "제보를 보내지 못했어요.",
  });
}

/**
 * 내가 표시한 장소(하트·다녀온 곳·별로였어요)의 ID 목록(최신순)과 장소 ID별 표시한 시각(ISO-8601)입니다. 내 목록을 날짜 띠로
 * 나눌 때 시각을 씁니다. 서버 응답은 장소 모듈 PlaceModels.PlaceMarkView(placeId, markedAt) 목록입니다.
 */
export type PlaceMarks = { ids: string[]; markedAt: Record<string, string> };

async function requestMarks(path: string, accessToken: string): Promise<PlaceMarks> {
  const items = await request<{ placeId: string; markedAt: string }[]>(path, accessToken);
  return {
    ids: items.map((item) => item.placeId),
    markedAt: Object.fromEntries(items.map((item) => [item.placeId, item.markedAt])),
  };
}

/** 하트(가볼 곳)한 장소와 하트한 시각입니다. */
export function getLikedPlaces(accessToken: string): Promise<PlaceMarks> {
  return requestMarks("/likes", accessToken);
}

/** 하트를 가볼 곳(가 보고 싶어요)으로 저장하거나 지웁니다. */
export function setPlaceLiked(accessToken: string, placeId: string, isLiked: boolean): Promise<void> {
  return request(`/${encodeURIComponent(placeId)}/like`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ liked: isLiked }),
  });
}

/**
 * 다녀온 곳: 빠른 저장했거나 기록한 적이 있는 장소입니다. 기록을 지워도 남고, 빠른 저장을 지우면 빠집니다(기록한 적이 없을 때).
 * 이 장소는 위치 확인 없이 언제든 기록할 수 있고, 별로였던 곳과 함께 '별로였어요'의 방문 근거가 됩니다(useMyPlaces).
 */
export function getVisitedPlaces(accessToken: string): Promise<PlaceMarks> {
  return requestMarks("/visits", accessToken);
}

/**
 * 기록 없이 다녀온 곳을 다녀온 곳에서 뺍니다(기록할 곳의 지우기). 그 가게의 빠른 저장도 함께 지워지고, 내 기록이 있는 곳은
 * 서버가 409로 막습니다(기록을 먼저 지워야 함).
 */
export function forgetVisitedPlace(accessToken: string, placeId: string): Promise<void> {
  return request(`/visits/${encodeURIComponent(placeId)}`, accessToken, {
    method: "DELETE",
    errorMessage: "다녀온 곳에서 빼지 못했어요.",
  });
}

/** 다녀왔지만 별로였던 곳과 별로라고 한 시각입니다. 발견·내 지도의 지도 마커에서 빠지고 맛객 신뢰에 엇갈림으로 반영됩니다(피드에는 그대로). */
export function getDislikedPlaces(accessToken: string): Promise<PlaceMarks> {
  return requestMarks("/dislikes", accessToken);
}

/** deviceLocation은 방문 근거(다녀온 곳 등)가 없을 때 보내는 지금 위치로, 서버가 가게 VISIT_RADIUS_METERS 안인지 다시 확인합니다. */
export function setPlaceDisliked(
  accessToken: string,
  placeId: string,
  isDisliked: boolean,
  deviceLocation: Coordinates | null = null,
): Promise<void> {
  return request(`/${encodeURIComponent(placeId)}/dislike`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ disliked: isDisliked, deviceLocation }),
  });
}
