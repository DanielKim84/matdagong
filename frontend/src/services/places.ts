/** 장소 모듈(맛집 목록·내 장소·내 기록·빠른 저장·하트·다녀온 곳·별로였던 곳) API 요청입니다. */
import { MY_PLACES_LOAD_FAILED_TITLE } from "../models/myPlace";
import type { SubscriptionFilter } from "../models/community";
import type { FoodFocus } from "../models/tasteTags";
import type { CursorPage } from "../utils/cursorPage";
import {
  KAKAO_PROVIDER_CODE,
  type NewPlace,
  type Place,
  type PlaceInfo,
  type PlaceSummary,
  type RecordVisibility,
  type Taster,
} from "../models/place";
import { deviceTimeZone } from "../utils/dateGroups";
import { retryLaterMessage } from "../utils/errorMessage";
import { kakaoPlaceAddress, kakaoPlaceCoordinates, type Coordinates, type GeoBounds } from "../utils/geo";
import { API_BASE_URL, ApiError, apiRequest, publicApiRequest, type ApiRequestOptions } from "./http";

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
};

/** 기록 응답(서버 TasterRecordView)입니다. 작성자 사진·캐릭터와 커뮤니티 프로필 값은 담겨 있지 않습니다. */
type TasterRecordResponse = Pick<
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
export function kakaoPlaceFromPlace(place: PlaceInfo): KakaoPlaceResult | null {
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

/**
 * 발견 목록·지도 핀 요청입니다(서버 PlaceModels.DiscoverRequest). 거르기(구독 여부·분야·음식 종류·탐색 태그·매장 이용)와 정렬은 서버 SQL이
 * 합니다(2026-12-22 점검 3번). 목록은 늘 area(지금 보이는 지도) 안만 보고 query가 있으면 그 안에서 찾습니다. 핀은 늘 area(지도 전체 범위)와 zoomLevel이
 * 필요합니다.
 */
export type DiscoverQuery = {
  query?: string;
  area?: GeoBounds | null;
  /** 구독 여부 칩(서버 DiscoverScope) */
  scope: SubscriptionFilter;
  /** 분야: 가게 분류로 식당만 · 카페·디저트만(서버 DiscoverRequest.focus) */
  focus: FoodFocus;
  /** 음식 종류·카페 종류. 여러 개면 그중 하나라도 기록된 곳(서버 DiscoverRequest.cuisines) */
  cuisines: string[];
  tags: string[];
  conditions: string[];
  sort?: "RECOMMENDED" | "DISTANCE";
  position?: Coordinates | null;
  cursor?: string | null;
  /** 지도에서 고른 핀 하나의 카드만 받을 때 */
  placeId?: string;
  zoomLevel?: number;
};

/** 발견 목록 한 묶음입니다(서버 DiscoverPage). totalCount는 조건에 맞는 전체 수(지금 지도 범위 안)입니다. */
export type DiscoverPage = CursorPage<PlaceSummary> & {
  totalCount: number;
};

/** 지도 핀 하나(서버 DiscoverPin): 좌표와 핀 가운데 얼굴입니다. 얼굴은 서버가 골랐습니다(구독 → 믿고 가는 맛객 → 최신). */
type DiscoverPin = {
  id: string;
  /** 가게 이름(핀의 화면 읽기용 이름) */
  name: string;
  latitude: number;
  longitude: number;
  kind: "SUBSCRIBED" | "OTHER";
  /** 믿고 가는 맛객의 기록이 있는 곳(별 표식) */
  trusted: boolean;
  tasterId: string | null;
  tasterName: string | null;
  avatar: string | null;
  avatarVariant: number;
};
/** 묶음 마커(서버 DiscoverCluster): 묶인 장소들의 평균 위치와 수입니다. */
type DiscoverCluster = { latitude: number; longitude: number; count: number };
/** 지도에 그릴 핀과 묶음입니다. 조건에 맞는 모든 장소가 둘 중 하나에 들어갑니다(서버가 배율에 맞춰 묶음). */
export type DiscoverPins = { pins: DiscoverPin[]; clusters: DiscoverCluster[] };

function discoverBody(discover: DiscoverQuery) {
  const query = discover.query?.trim() || null;
  const area = discover.area;
  return {
    query,
    south: area?.south ?? null,
    west: area?.west ?? null,
    north: area?.north ?? null,
    east: area?.east ?? null,
    scope: discover.scope,
    focus: discover.focus,
    cuisines: discover.cuisines,
    tags: discover.tags,
    conditions: discover.conditions,
    sort: discover.sort ?? "RECOMMENDED",
    latitude: discover.position?.latitude ?? null,
    longitude: discover.position?.longitude ?? null,
    cursor: discover.cursor ?? null,
    placeId: discover.placeId ?? null,
    zoomLevel: discover.zoomLevel ?? null,
  };
}

/**
 * 발견 목록·검색 결과 한 묶음(20곳)입니다(서버 PlaceDiscoverService.list). 거르기가 길어 POST 본문으로 보냅니다(조회만 함).
 * 검색어·지도·조건이 바뀌면 부르는 쪽이 이전 요청을 취소합니다.
 */
export function discoverPlaces(
  accessToken: string,
  discover: DiscoverQuery,
  signal?: AbortSignal,
): Promise<DiscoverPage> {
  return request<DiscoverPage>("/discover", accessToken, {
    method: "POST",
    body: JSON.stringify(discoverBody(discover)),
    signal,
    errorMessage: retryLaterMessage("맛집을 불러오지 못했어요."),
  });
}

/** 목록과 같은 거르기에 맞는 곳의 수만 받습니다(서버 PlaceDiscoverService.count, 필터 화면의 "N곳 보기"). */
export function discoverCount(accessToken: string, discover: DiscoverQuery, signal?: AbortSignal): Promise<number> {
  return request<{ totalCount: number }>("/discover/count", accessToken, {
    method: "POST",
    body: JSON.stringify(discoverBody(discover)),
    signal,
    errorMessage: retryLaterMessage("맛집 수를 불러오지 못했어요."),
  }).then((count) => count.totalCount);
}

/** 발견 지도 핀과 묶음 마커입니다(서버 PlaceDiscoverService.pins, 목록과 같은 거르기). */
export function discoverPins(
  accessToken: string,
  discover: DiscoverQuery,
  signal?: AbortSignal,
): Promise<DiscoverPins> {
  return request<DiscoverPins>("/discover/pins", accessToken, {
    method: "POST",
    body: JSON.stringify(discoverBody(discover)),
    signal,
    errorMessage: retryLaterMessage("지도를 불러오지 못했어요."),
  });
}

/** 피드 갈래입니다(서버 PlaceModels.FeedScope): 구독한 맛객 기록만(피드 "구독" 칩) · 모든 맛객 기록("전체" 칩). */
export type FeedScope = "SUBSCRIBED" | "ALL";

/**
 * 다른 맛객의 공개 기록을 최신순으로 한 묶음 받습니다(서버 PlaceBrowseService.feed, 카드 하나가 기록 하나이고 lead가 그 기록). 한 묶음
 * 수(10개)와 구독한 맛객은 서버가 정하므로 화면은 갈래와 앞 묶음의 nextCursor만 보냅니다(2026-12-22: 그동안 구독 ID를 본문에 담아 보냄).
 */
export function getFeedPage(
  accessToken: string,
  scope: FeedScope,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<CursorPage<PlaceSummary>> {
  const query = new URLSearchParams({ scope });
  if (cursor) query.set("cursor", cursor);
  return request<CursorPage<PlaceSummary>>(`/feed?${query}`, accessToken, {
    signal,
    errorMessage: "피드를 불러오지 못했어요.",
  });
}

/**
 * 스토리 줄의 맛객 한 명입니다(서버 PlaceModels.StoryGroupView). records는 스토리 뷰어가 넘겨 볼 기록으로, 안 본 새 기록이 있으면 그것만
 * 오래된 것부터(최대 story.limit개), 없으면 가장 최근 기록 몇 개를 최신부터 담습니다. 기록이 없는 구독 맛객은 records가 비어 있습니다.
 */
export type StoryGroupItem = { tasterId: string; unseenCount: number; records: PlaceSummary[] };

/**
 * 피드 스토리 줄을 구독한 맛객 20명씩 받습니다(서버 PlaceBrowseService.stories). 안 본 새 기록이 있는 맛객이 앞에 오도록 서버가 줄 세우고,
 * cursor는 앞 묶음의 nextCursor입니다.
 */
export function getStoryPage(
  accessToken: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<CursorPage<StoryGroupItem>> {
  return request<CursorPage<StoryGroupItem>>(
    `/stories${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    accessToken,
    {
      signal,
      errorMessage: "스토리를 불러오지 못했어요.",
    },
  );
}

/** 스토리 뷰어가 띄운 기록을 본 기록으로 남깁니다(서버 PlaceBrowseService.markStorySeen, 다음 스토리 줄의 순서·안 본 수에 씀). */
export function markStorySeen(accessToken: string, placeId: string, tasterId: string): Promise<void> {
  return request("/stories/seen", accessToken, {
    method: "POST",
    body: JSON.stringify({ placeId, tasterId }),
    errorMessage: "본 기록을 남기지 못했어요.",
  });
}

/**
 * 그 맛객이 공개로 기록한 장소를 최신순으로 20곳씩 받습니다(맛객 프로필·추천 맛객 미리 보기, 서버 PlaceBrowseService.byTaster).
 * cursor는 앞 묶음의 nextCursor입니다. 토큰이 없으면(둘러보기) 공개 주소로 받습니다.
 */
export function getTasterPlaces(
  accessToken: string,
  tasterId: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<CursorPage<PlaceSummary>> {
  const path = `/tasters/${encodeURIComponent(tasterId)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`;
  const errorMessage = "맛객 기록을 불러오지 못했어요.";
  if (!accessToken)
    return publicApiRequest<CursorPage<PlaceSummary>>(`${API_BASE_URL}/v1/public/places${path}`, {
      signal,
      errorMessage,
    });
  return request<CursorPage<PlaceSummary>>(path, accessToken, { signal, errorMessage });
}

/** 맛객 프로필 "맛집 지도"의 핀 하나(그 맛객이 공개로 기록한 장소)입니다. */
type TasterPin = { id: string; name: string; latitude: number; longitude: number };
/**
 * 맛객 프로필 "맛집 지도"의 핀과 묶음입니다(서버 PlaceBrowseService.tasterPins). totalCount는 지도에 올릴 수 있는 모든 장소 수,
 * bounds는 그 장소를 모두 감싸는 범위(없으면 null)입니다.
 */
export type TasterPins = {
  pins: TasterPin[];
  clusters: DiscoverCluster[];
  totalCount: number;
  bounds: GeoBounds | null;
};

/**
 * 맛객 프로필 "맛집 지도"의 핀을 받습니다. area(지도 범위)가 없으면 핀 없이 수와 감싸는 범위만 옵니다(지도를 처음 맞출 때).
 * 토큰이 없으면(둘러보기) 공개 주소로 받습니다.
 */
export function getTasterPins(
  accessToken: string,
  tasterId: string,
  pinsRequest: { area: GeoBounds | null; zoomLevel: number },
  signal?: AbortSignal,
): Promise<TasterPins> {
  const { area, zoomLevel } = pinsRequest;
  const query = area
    ? `?south=${area.south}&west=${area.west}&north=${area.north}&east=${area.east}&zoomLevel=${zoomLevel}`
    : "";
  const path = `/tasters/${encodeURIComponent(tasterId)}/pins${query}`;
  const errorMessage = "맛집 지도를 불러오지 못했어요.";
  if (!accessToken)
    return publicApiRequest<TasterPins>(`${API_BASE_URL}/v1/public/places${path}`, { signal, errorMessage });
  return request<TasterPins>(path, accessToken, { signal, errorMessage });
}

/** 맛집 상세 한 곳(장소 정보 + 보이는 맛객 기록)입니다. 맛객이 많으면 일부 기록은 메뉴·태그를 빼고 오고(partial) 펼칠 때 getPlaceRecord로 받습니다. */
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

/** 맛집 상세를 열었다고 알려 "최근 본 곳"에 남깁니다. */
export function rememberRecentPlace(accessToken: string, placeId: string): Promise<void> {
  return request("/recent", accessToken, { method: "POST", body: JSON.stringify({ placeId }) });
}

/**
 * 화면 표시(하트 · 다녀온 곳 · 별로였던 곳 · 내 기록이 있는 곳)에 쓰는 장소 ID 묶음입니다(서버 MyPlaceService.marks). 로그인할 때 한 번
 * 받고 활동마다 그 ID만 고칩니다(app/useMyPlaces). 장소 내용은 목록 화면마다 getMyPlacePage로 나눠 받습니다.
 */
export type MyMarks = { liked: string[]; visited: string[]; disliked: string[]; recorded: string[] };

/** 로그인할 때 한 번 받는 내 표시 ID 묶음입니다(MyMarks). */
export function getMyMarks(accessToken: string): Promise<MyMarks> {
  return request<MyMarks>("/mine/marks", accessToken, { errorMessage: `${MY_PLACES_LOAD_FAILED_TITLE}.` });
}

/** 나 탭 숫자 칸·바로 가기 줄과 내 지도 세 칸의 수입니다(서버 MyPlaceService.counts). */
export type MyPlaceCounts = { wish: number; toRecord: number; record: number; disliked: number; recent: number };

/** 내 장소 갈래별 수를 받습니다(MyPlaceCounts). 내 장소가 바뀌면 hooks/useMyPlaceCounts가 다시 받습니다. */
export function getMyPlaceCounts(accessToken: string, signal?: AbortSignal): Promise<MyPlaceCounts> {
  return request<MyPlaceCounts>("/mine/counts", accessToken, {
    signal,
    errorMessage: "내 장소 수를 불러오지 못했어요.",
  });
}

/**
 * 내 장소 목록 종류입니다(서버 MyPlaceModels.MyPlaceList). TO_RECORD는 다녀온 곳 갈래(나 탭 "기록할 곳"), DRAFTS는 그 가운데 빠른
 * 저장이 있는 곳(기록하기 1단계 "빠른 저장한 곳 이어서 쓰기"), ALL은 세 갈래 모두(내 지도 아래 목록 판 · "장소 검색", 내 기록 → 다녀온 곳 →
 * 가볼 곳 순)입니다.
 */
export type MyPlaceListKind = "WISH" | "RECORD" | "TO_RECORD" | "DRAFTS" | "DISLIKED" | "RECENT" | "ALL";
/** 서버가 부르는 내 장소 갈래입니다. 화면 이름(screens/mymap/myMapModel MyPlaceCategory)으로는 categoryOfServer로 바꿉니다. */
export type ServerPlaceCategory = "RECORD" | "VISITED" | "WISH";

/**
 * 내 장소 목록 한 줄입니다(서버 MyPlaceView). at은 줄 세우고 날짜 띠로 나누는 시각(하트한 때 · 기록한 때 · 빠른 저장한 때 · 별로라고 한
 * 때 · 마지막으로 본 때), category는 이 장소의 내 갈래(없으면 null), draft는 기록할 곳 줄의 빠른 저장입니다.
 */
export type MyPlaceItem = {
  at: string;
  category: ServerPlaceCategory | null;
  place: PlaceSummary;
  draft: QuickPlaceDraft | null;
};

/**
 * 내 장소 목록 한 묶음(20곳)입니다. 아래 값은 첫 묶음에만 맞게 오고 조건 전체 기준입니다: totalCount(고른 칩·기간에 맞는 수),
 * allCount(그 목록 전체 수), dayCounts(기기 시간대 날마다 수, 최근 LIST_RULES.dayBandPastDays일만), cuisines(가볼 곳 분류 칩),
 * publicCount · privateCount(내 기록 칩).
 */
export type MyPlacePage = CursorPage<MyPlaceItem> & {
  totalCount: number;
  allCount: number;
  dayCounts: { day: string; count: number }[];
  cuisines: string[];
  publicCount: number;
  privateCount: number;
};

/**
 * 내 장소 목록 조건입니다. from·to는 기록 달력의 그 달·그날(ISO-8601), placeId는 그 장소 한 줄만(한 줄 고치기·내 지도 카드), area는 그
 * 지도 범위 안만, near는 그 위치에서 가까운 곳부터(내 지도 목록 판의 "가까운순")입니다.
 */
export type MyPlaceQuery = {
  kind: MyPlaceListKind;
  cuisine?: string | null;
  visibility?: RecordVisibility | null;
  from?: string | null;
  to?: string | null;
  placeId?: string | null;
  /** 이 지도 범위 안만(내 지도 아래 목록 판). 핀 요청의 visibleArea와 같은 범위를 줍니다. */
  area?: GeoBounds | null;
  /** 내 위치. 주면 갈래·최근 순 대신 가까운 곳부터 줄 세웁니다(서버 MyPlaceService.list near). */
  near?: Coordinates | null;
};

/** 내 장소 목록 한 묶음입니다(서버 MyPlaceService.list). cursor는 앞 묶음의 nextCursor(첫 묶음은 null)입니다. */
export function getMyPlacePage(
  accessToken: string,
  query: MyPlaceQuery,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<MyPlacePage> {
  const params = new URLSearchParams({ kind: query.kind, zone: deviceTimeZone() });
  if (query.cuisine) params.set("cuisine", query.cuisine);
  if (query.visibility) params.set("visibility", query.visibility);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.placeId) params.set("placeId", query.placeId);
  if (query.area) {
    params.set("south", String(query.area.south));
    params.set("west", String(query.area.west));
    params.set("north", String(query.area.north));
    params.set("east", String(query.area.east));
  }
  if (query.near) {
    params.set("latitude", String(query.near.latitude));
    params.set("longitude", String(query.near.longitude));
  }
  if (cursor) params.set("cursor", cursor);
  return request<MyPlacePage>(`/mine/list?${params}`, accessToken, {
    signal,
    errorMessage: `${MY_PLACES_LOAD_FAILED_TITLE}.`,
  });
}

/** 내 지도 범위 칩(서버 MyMapScope)입니다. */
export type MyMapScopeQuery = "ALL" | ServerPlaceCategory;
/** 내 지도 핀 하나(서버 MyPin)입니다. privateRecord는 내 기록이 나만 보기인 곳(자물쇠)입니다. */
type MyPin = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  category: ServerPlaceCategory;
  privateRecord: boolean;
};
/**
 * 내 지도에 그릴 핀과 묶음입니다(서버 MyPlaceService.pins). visibleCount는 마커가 2/3 이상 보이는 범위 안 수, bounds는 고른 갈래 모든
 * 장소를 감싸는 범위("내 장소 모두 보기")입니다.
 */
export type MyPins = { pins: MyPin[]; clusters: DiscoverCluster[]; visibleCount: number; bounds: GeoBounds | null };

/**
 * 내 지도 마커를 받습니다. area는 마커를 받을 범위(보이는 범위보다 넉넉히, 조금 옮겨도 다시 받지 않게), visibleArea는 지금 화면에
 * 보이는 범위("지도에 보이는 곳 N곳"의 수 visibleCount를 셈)입니다. area가 없으면 서버는 마커 없이 수와 내 장소 전체 범위만 보냅니다
 * (MyPlaceService.pins).
 */
export function getMyPins(
  accessToken: string,
  pinsRequest: { scope: MyMapScopeQuery; area: GeoBounds | null; visibleArea: GeoBounds | null; zoomLevel: number },
  signal?: AbortSignal,
): Promise<MyPins> {
  const { scope, area, visibleArea, zoomLevel } = pinsRequest;
  return request<MyPins>("/mine/pins", accessToken, {
    method: "POST",
    body: JSON.stringify({
      scope,
      south: area?.south ?? null,
      west: area?.west ?? null,
      north: area?.north ?? null,
      east: area?.east ?? null,
      visibleSouth: visibleArea?.south ?? null,
      visibleWest: visibleArea?.west ?? null,
      visibleNorth: visibleArea?.north ?? null,
      visibleEast: visibleArea?.east ?? null,
      zoomLevel,
    }),
    signal,
    errorMessage: retryLaterMessage("내 지도를 불러오지 못했어요."),
  });
}

/**
 * 기록 달력·나 탭 이번 주의 날마다 내 기록 수와 그날 대표 사진입니다(서버 MyPlaceService.recordDays, from 이상 to 미만, 45일까지).
 * photo는 그날 가장 나중에 남긴 기록의 첫 사진 주소이고 사진이 없으면 null입니다(기록 달력 칸에 넣음).
 */
export function getRecordDays(
  accessToken: string,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<{ day: string; count: number; photo: string | null }[]> {
  const params = new URLSearchParams({ from, to, zone: deviceTimeZone() });
  return request(`/mine/record-days?${params}`, accessToken, {
    signal,
    errorMessage: "기록 달력을 불러오지 못했어요.",
  });
}

/** 맛다공에 있는 카카오 가게 하나입니다(서버 ProviderMatch). category는 내 갈래(없으면 null)입니다. */
export type ProviderMatch = { providerPlaceId: string; category: ServerPlaceCategory | null; place: PlaceSummary };

/** 한 번에 물을 수 있는 카카오 가게 수입니다(서버 ProviderLookupRequest의 최대 30과 같음). */
const LOOKUP_MAX = 30;

/**
 * 카카오 가게 ID들로 맛다공 장소와 내 갈래를 찾습니다(서버 MyPlaceService.lookup). 카카오 가게 목록(기록하기·빠른 저장의 가게 고르기,
 * 내 지도·발견의 가게 검색)이 내 갈래 이름표·맛다공 기록 수를 붙이고 맛다공 상세로 잇는 데 씁니다. 카카오가 한 번에 15곳씩 주므로
 * 보통 한 번에 묻고, 많으면 30곳씩 나눠 묻습니다.
 */
export async function lookupKakaoPlaces(
  accessToken: string,
  kakaoPlaceIds: string[],
  signal?: AbortSignal,
): Promise<ProviderMatch[]> {
  const ids = [...new Set(kakaoPlaceIds)];
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += LOOKUP_MAX) chunks.push(ids.slice(index, index + LOOKUP_MAX));
  const results = await Promise.all(
    chunks.map((chunk) =>
      request<ProviderMatch[]>("/mine/providers/lookup", accessToken, {
        method: "POST",
        body: JSON.stringify({ providerCode: KAKAO_PROVIDER_CODE, providerPlaceIds: chunk }),
        signal,
        errorMessage: "가게 정보를 불러오지 못했어요.",
      }),
    ),
  );
  return results.flat();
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

/**
 * 가게에서 빠른 저장을 합니다. deviceLocation은 지금 기기 위치로, 장소 모듈이 가게와 VISIT_RADIUS_METERS 안인지 다시 확인합니다.
 * 저장한 맛다공 장소 ID를 돌려줘, 부르는 쪽이 다녀온 곳 표시와 그 한 줄만 고칩니다(app/myPlaceChanges).
 */
export function saveQuickPlaceDraft(
  accessToken: string,
  place: KakaoPlaceResult,
  deviceLocation: Coordinates | null,
): Promise<{ placeId: string }> {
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

/** 빠른 저장한 곳 하나를 지웁니다. 맛다공 장소 ID가 아니라 제공처(카카오) 가게 ID와 제공처 코드로 가리킵니다. */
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

/** 하트를 가볼 곳(가 보고 싶어요)으로 저장하거나 지웁니다. */
export function setPlaceLiked(accessToken: string, placeId: string, isLiked: boolean): Promise<void> {
  return request(`/${encodeURIComponent(placeId)}/like`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ liked: isLiked }),
  });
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
