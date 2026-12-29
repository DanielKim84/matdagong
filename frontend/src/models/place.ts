/** 지도·목록·상세가 함께 쓰는 장소와 맛객 기록 자료형, 그리고 화면 주소(#화면) 목록입니다. */
import { formatDistance, mainCategory } from "../utils/format";
import { distanceMeters, kakaoPlaceCoordinates, type Coordinates } from "../utils/geo";
import { PLACE_RULES } from "./appRules";
import type { ActivityScope, TasterKind } from "./community";
import type { TrustLevel } from "./trust";

/** 장소 정보 제공처 코드입니다. 지금은 카카오 장소만 고릅니다. 장소 모듈 PlaceIdentifiers.KAKAO와 같은 값입니다. */
export const KAKAO_PROVIDER_CODE = "KAKAO";

/**
 * 맛집 상세 응답(장소 모듈 PlaceView)과 같은 모양입니다(기록 작성자 사진·캐릭터만 app/enrichPlaces가 채움). 모든 기록을 담는 것은
 * 상세뿐이고, 목록은 카드가 그리는 것만 담은 PlaceSummary입니다(2026-12-22 점검 4번).
 */
export type Place = {
  id: string;
  /** 장소 정보 제공처입니다(KAKAO_PROVIDER_CODE). */
  providerCode: string;
  /** 제공처의 장소 ID(카카오 장소 ID). 같은 가게의 맛객 기록을 하나의 장소로 묶는 기준입니다. */
  providerPlaceId: string;
  roadAddress: string | null;
  lotAddress: string | null;
  providerPhone: string | null;
  providerUrl: string | null;
  name: string;
  category: string;
  address: string;
  latitude: number;
  longitude: number;
  /** 맛객별 기록(최신순). 상세의 기록 순서는 screens/place/placeRecords가 정합니다. */
  tasters: Taster[];
  /**
   * 관리자가 가게 제보로 폐업 표시한 가게(장소 모듈 PlaceView.closed). 발견 지도·검색에는 오지 않고, 상세(PlaceOverview)와
   * 목록 카드(PlaceCard)에 "폐업"을 붙입니다. 카카오 검색 결과로 만든 장소에는 없습니다.
   */
  closed?: boolean;
};

/** 목록 줄과 상세가 함께 가진 장소 정보(기록 빼고)입니다. 지도 마커·거리·주소 줄은 이것만 봅니다. */
export type PlaceInfo = Omit<Place, "tasters">;

/**
 * 목록 카드에 그리는 기록 하나입니다(장소 모듈 RecordSummaryView). 작성자 사진·신뢰·취향 %는 담지 않고 화면이 보이는 맛객만
 * 맛객 정보(app/useTasterProfiles)로 채웁니다.
 */
export type RecordSummary = {
  tasterId: string;
  tasterName: string;
  /** 추천 이유(한마디) */
  note: string;
  /** 그 기록의 첫 사진 주소. 없으면 null */
  photo: string | null;
  visibility: RecordVisibility;
  recordedAt: string;
  /** 기록 내용을 마지막으로 고친 시각. 고친 적 없으면 null(피드 카드 "수정됨") */
  editedAt: string | null;
};

/**
 * 목록 한 줄의 장소입니다(장소 모듈 PlaceSummaryView): 발견·피드·스토리·맛객 추천 맛집·내 지도·최근 본 곳·내 기록. 그동안 목록도
 * 모든 기록을 받아 화면이 대표 맛객·사진을 골랐는데(2026-12-22 점검 4번) 이제 서버가 고른 기록만 옵니다. 상세는 Place입니다.
 */
export type PlaceSummary = PlaceInfo & {
  /** 나를 뺀 다른 맛객의 보이는 공개 기록 수(카드 "맛객 민지 외 N명"). 발견은 고른 구독 여부 안의 수입니다. */
  recordCount: number;
  /** 카드 대표 사진(대표 기록 → 내 기록 → 그 장소의 다른 기록 사진, 서버가 고름). 없으면 null */
  photo: string | null;
  /**
   * 카드의 대표 맛객 기록입니다. 발견·내 지도·최근 본 곳은 서버 추천 순서(믿고 가는 맛객 → 구독 → 취향 % → 최신, 장소 모듈
   * TasterAffinity.leadOrder)의 첫 기록, 피드·스토리·맛객 추천 맛집은 그 카드의 기록입니다. 다른 맛객 기록이 없으면 null
   */
  lead: RecordSummary | null;
  /** 내 기록(최근 본 곳·내 기록 목록만 담김). 없으면 null */
  mine: RecordSummary | null;
  /**
   * 내가 구독한 맛객 가운데 이 장소에 공개 기록을 남긴 맛객 수와 그중 가장 나중에 기록한 맛객입니다(카드 사진 위 "구독 N명" 알약,
   * components/SubscribedPhotoBadge). 대표 맛객(lead)은 믿고 가는 맛객이 먼저라 구독한 맛객이 아닐 수 있어 서버가 따로 셉니다.
   */
  subscribedCount: number;
  subscribedTasterId: string | null;
};

/**
 * 맛집 상세를 목록 줄 모양으로 바꿉니다. 기록을 저장한 뒤 받은 상세(내 기록 목록·발견 목록에 바로 넣기)와 가볼 곳 저장 응답에
 * 씁니다. 대표 기록은 첫 다른 맛객 기록이고 수는 나를 뺀 기록 수입니다(서버가 다시 보낼 때까지의 잠깐 값).
 */
export function summaryOfPlace(place: Place, isMine: (tasterId: string) => boolean): PlaceSummary {
  const { tasters, ...info } = place;
  const mine = tasters.find((taster) => isMine(taster.tasterId));
  const others = tasters.filter((taster) => !isMine(taster.tasterId) && taster.visibility !== "PRIVATE");
  const recordSummary = (taster: Taster): RecordSummary => ({
    tasterId: taster.tasterId,
    tasterName: taster.tasterName,
    note: taster.note,
    photo: taster.photos?.find(Boolean) ?? null,
    visibility: taster.visibility ?? "PUBLIC",
    recordedAt: taster.recordedAt ?? "",
    editedAt: taster.editedAt ?? null,
  });
  const lead = others[0] ? recordSummary(others[0]) : null;
  const mineSummary = mine ? recordSummary(mine) : null;
  return {
    ...info,
    recordCount: others.length,
    photo: lead?.photo ?? mineSummary?.photo ?? null,
    lead,
    mine: mineSummary,
    // 구독한 맛객 수는 서버가 셉니다. 서버가 다시 보낼 때까지는 알약을 그리지 않습니다.
    subscribedCount: 0,
    subscribedTasterId: null,
  };
}

/**
 * 상세 응답이 오기 전 잠깐 그릴 상세입니다(목록에서 맛집을 열었을 때). 목록 줄에 있는 내 기록·대표 기록만 담고, 메뉴·태그가 빠졌으므로
 * partial로 둡니다(상세 응답이 오면 바로 바뀜, app/enrichPlaces).
 */
export function previewPlace(summary: PlaceSummary, myTasterId: string): Place {
  const { lead, mine, photo: _photo, ...info } = summary;
  const asTaster = (record: RecordSummary, tasterId: string): Taster => ({
    tasterId,
    tasterName: record.tasterName,
    avatar: "",
    avatarVariant: 1,
    note: record.note,
    photos: record.photo ? [record.photo] : [],
    visibility: record.visibility,
    recordedAt: record.recordedAt,
    editedAt: record.editedAt,
    partial: true,
  });
  const tasters = [...(mine ? [asTaster(mine, myTasterId)] : []), ...(lead ? [asTaster(lead, lead.tasterId)] : [])];
  return { ...info, tasters };
}

/** 동네(읍·면·동·가)입니다. "종로3가"·"천호2동"처럼 숫자가 붙은 것도 받고, 숫자로 시작하는 아파트 "101동"은 뺍니다. */
const NEIGHBORHOOD_PART = /^[가-힣]+\d*(동|읍|면|가)$/;
/** 도로명("세종대로"·"동교로46길"). 동이 없는 도로명 주소에서 대신 씁니다. */
const ROAD_PART = /^[가-힣\d]+(로|길)$/;

/**
 * 가게 줄·맛집 상세에 쓰는 동네 이름입니다. 동만으로는 어디인지 바로 알기 어려워 바로 앞 시·군·구를 붙입니다
 * ("서울 마포구 연남동 223-1" → "마포구 연남동", "제주특별자치도 제주시 노형동" → "제주시 노형동",
 * "경기 성남시 분당구 정자동" → "분당구 정자동"). 줄이 길어져 두 줄이 되지 않도록 시·도와 건물 번호는 붙이지 않고,
 * 시·도 바로 다음이 동이면(세종) 동만 씁니다. 동은 지번 주소에만 있어 lotAddress를 먼저 보고, 도로명 주소뿐이라 동이 없으면
 * 도로명을 대신 씁니다("서울 중구 세종대로 110" → "중구 세종대로"). 둘 다 못 찾으면 시·군·구입니다.
 */
export function placeNeighborhood(place: Pick<PlaceInfo, "lotAddress" | "address">): string {
  const parts = (place.lotAddress || place.address || "").split(/\s+/).filter(Boolean);
  const neighborhood = parts.findIndex((part) => NEIGHBORHOOD_PART.test(part));
  const index = neighborhood >= 0 ? neighborhood : parts.findIndex((part, at) => at > 1 && ROAD_PART.test(part));
  if (index < 0) return parts[1] ?? "";
  const district = index > 1 && /(시|군|구)$/.test(parts[index - 1]) ? parts[index - 1] : "";
  return [district, parts[index]].filter(Boolean).join(" ");
}

/**
 * 카카오 검색 결과의 동네입니다(placeNeighborhood). 대표 주소(kakaoPlaceAddress)는 도로명이라 동이 없어서
 * 지번 주소(address_name)에서 동을 찾습니다. 기록하기·빠른 저장 가게 목록과 내 지도 장소 검색이 씁니다.
 */
function kakaoNeighborhood(result: Pick<KakaoPlaceResult, "address_name" | "road_address_name">): string {
  return placeNeighborhood({
    address: result.road_address_name || result.address_name,
    lotAddress: result.address_name || null,
  });
}

/**
 * 가게 줄·맛집 상세의 "분류 첫 단계 · 거리 · 동네"(보드 05-01·06-01·09-01·13·14, "한식 · 350m · 연남동")입니다. 거리를 모르면(null)
 * 빼고 잇습니다. 모든 목록이 같은 순서를 쓰도록 이 함수 하나로 만듭니다(placeRowMeta · kakaoRowMeta · 맛집 상세 PlaceOverview).
 */
export function rowMetaLine(
  category: string | null | undefined,
  distance: number | null,
  neighborhood: string,
): string {
  return [mainCategory(category), formatDistance(distance), neighborhood].filter(Boolean).join(" · ");
}

/**
 * 맛다공 장소(또는 좌표·주소가 있는 빠른 저장) 줄의 "분류 · 거리 · 동네"입니다. 거리는 지금 위치(position)를 알 때만 넣습니다.
 * 발견·내 지도 카드, 나 탭 목록, 기록 달력, 맛객 추천 맛집, 장소 검색, 맛객 미리 보기가 함께 씁니다.
 */
export function placeRowMeta(
  place: Pick<PlaceInfo, "lotAddress" | "address" | "latitude" | "longitude"> & { category: string | null },
  position?: Coordinates | null,
): string {
  return rowMetaLine(place.category, position ? distanceMeters(position, place) : null, placeNeighborhood(place));
}

/** 카카오 검색 결과 줄의 "분류 · 거리 · 동네"입니다(기록하기·빠른 저장 가게 목록, 장소 검색, 발견 검색 끝 카카오 가게). */
export function kakaoRowMeta(result: KakaoPlaceResult, position?: Coordinates | null): string {
  return rowMetaLine(
    result.category_name,
    position ? distanceMeters(position, kakaoPlaceCoordinates(result)) : null,
    kakaoNeighborhood(result),
  );
}

export type Taster = {
  tasterId: string;
  tasterName: string;
  /**
   * 맛객 사진 주소(없으면 빈 문자열)와 기본 캐릭터 번호입니다. 장소 응답에는 없어 app/enrichPlaces가 커뮤니티 프로필로
   * 채웁니다.
   */
  avatar: string;
  avatarVariant: number;
  note: string;
  menus?: RecommendedMenu[];
  photos?: string[];
  tags?: string[];
  tagGroups?: Record<string, string>;
  /** 직접 다녀와 확인한 매장 이용 정보. 커뮤니티 태그 사전의 매장 이용(VISIT) 태그 이름입니다(장소 모듈이 저장할 때 확인). */
  visitConditions?: string[];
  /** 커뮤니티 프로필의 배경 사진 주소(올린 순서). 장소 응답의 기록에는 없습니다. */
  profileCoverUrls?: string[];
  activityScope?: ActivityScope;
  /** 커뮤니티 프로필의 활동 지역(최대 3곳). 장소 응답의 기록에는 없습니다. */
  activityRegions?: string[];
  intro?: string;
  subscriberCount?: number;
  /** 기록을 남긴 시각(ISO-8601). 커뮤니티 프로필로 만든 맛객에는 없습니다. */
  recordedAt?: string | null;
  /** 기록 내용을 마지막으로 고친 시각(ISO-8601). 고친 적 없으면 null(서버 TasterRecordView.editedAt). 피드 카드 "수정됨"에 씁니다. */
  editedAt?: string | null;
  profileTags?: string[];
  /**
   * 맛객 프로필의 공개 기록 수("기록 N곳", 서버 TasterView.recordCount). 내가 고른 피하고 싶은 조건으로 빠지는 장소의 기록은 뺀 수라
   * 맛객 프로필 추천 맛집 목록과 같은 곳을 셉니다. 장소 응답의 기록에는 없습니다.
   */
  publicRecordCount?: number;
  /** 공개 기록으로 서버가 정한 분야. 공개 기록이 없으면 null입니다(서버 TasterView.kind). */
  kind?: TasterKind | null;
  /** 맛객 탭 "내 주변"·"내 지역"을 골랐을 때 그 범위 안 공개 기록 수(서버 TasterView.scopeRecordCount). 다른 때는 null입니다. */
  scopeRecordCount?: number | null;
  /** 나와의 취향 일치율(0~100). 비교할 수 없으면 null(서버 TasterView.matchScore). 화면은 0과 null 모두 취향 %를 숨깁니다(TasteScore). */
  matchScore?: number | null;
  /** 같은 맛집 경험으로 쌓인 나와의 신뢰 %. 함께 다녀온 맛집이 없으면 null이고 취향 %를 대신 보여 줍니다. */
  trustScore?: number | null;
  trustLevel?: TrustLevel | null;
  visibility?: RecordVisibility;
  /**
   * 맛집 상세에서 맛객이 많아 대표 메뉴·취향 태그를 빼고 받은 기록이면 true입니다(서버 TasterRecordView.partial,
   * PlaceViewLoader.DETAIL_FULL_RECORDS). 상세에서 그 맛객을 고르면 actions.loadPlaceRecord로 전체 기록을 받아 채웁니다.
   */
  partial?: boolean;
};

/** 기록의 공개 범위(서버 RecordVisibility): 공개 · 나만 보기 */
export type RecordVisibility = "PUBLIC" | "PRIVATE";

/**
 * 화면에 넘기는 장소 목록에서 내 기록의 tasterId입니다. app/enrichPlaces가 서버의 내 계정 ID를 이 값으로 바꿔 둡니다.
 * 서버 응답의 계정 ID까지 함께 판별해야 하면 useAppData().isMyTasterId를 씁니다.
 */
export const MY_TASTER_ID = "me";

/**
 * 직접 다녀온 곳만 기록·빠른 저장하도록 허용하는 현재 위치와 가게 사이 거리(m)입니다. 장소 모듈
 * NearbyPlaceGuard.MAX_VISIT_DISTANCE_METERS와 같은 값으로 함께 바꿉니다.
 * 안내 문구는 VISIT_RADIUS_LABEL을 써서 숫자를 바꿀 때 문구가 따로 남지 않게 합니다(약관은 서버가 NearbyPlaceGuard 값으로 채움).
 */
export const VISIT_RADIUS_METERS = PLACE_RULES.visitDistanceMeters;
export const VISIT_RADIUS_LABEL = `${VISIT_RADIUS_METERS / 1000}km`;

/** 맛다공 장소가 카카오 검색에서 고른 가게(카카오 장소 ID)와 같은 곳인지 확인합니다. */
export function isSameKakaoPlace(
  place: Pick<PlaceInfo, "providerCode" | "providerPlaceId">,
  kakaoPlaceId: string,
): boolean {
  return place.providerCode === KAKAO_PROVIDER_CODE && place.providerPlaceId === kakaoPlaceId;
}

/** 화면용 장소 목록의 기록이 내 기록인지 확인합니다. */
export function isMyTaster(taster: Pick<Taster, "tasterId">): boolean {
  return taster.tasterId === MY_TASTER_ID;
}

/**
 * 카페·디저트 계열 분류인지 확인합니다. 사진이 없을 때 커피 기호와 음식 기호를 고르는 데, 기록하기의 태그 묶음
 * (record/recordModel initialFoodKind)을 정하는 데 씁니다. 맛객 분야는 서버가 같은 낱말(shared/app-rules.json)로 정해 줍니다(TasterView.kind).
 */
export function isCafeCategory(category?: string | null): boolean {
  const text = category ?? "";
  return PLACE_RULES.cafeCategoryWords.some((word) => text.includes(word));
}

/**
 * 맛객이 직접 추천한 메뉴명 · 가격 · 사진입니다. 셋 다 꼭 있습니다(장소 DB restaurant_record_menus.price_amt · photo_data NOT NULL,
 * 가격은 0원 이상). 서버(PlaceViewLoader)는 메뉴마다 사진 주소를 늘 보내고, 기록하기는 세 칸을 모두 채운 줄만 저장합니다
 * (recordValidation menuStepError, 서버 MenuInput).
 * checkedAt은 서버가 정하는 "맛객이 이름·가격을 적은 시각"(MenuView.checkedAt)이라 저장할 때는 보내지 않습니다.
 */
export type RecommendedMenu = { name: string; price: number; photo: string; checkedAt?: string };

/** 기록하기가 저장할 때 보내는 새 기록입니다(recordPayload.buildNewPlace가 만듦). */
export type NewPlace = {
  providerCode: string;
  providerPlaceId: string;
  roadAddress?: string;
  lotAddress?: string;
  providerPhone?: string;
  providerUrl?: string;
  name: string;
  category: string;
  address: string;
  latitude: number;
  longitude: number;
  reason: string;
  menus: RecommendedMenu[];
  /** 고른 태그 이름입니다. 분류는 보내지 않고 장소 모듈이 태그 사전에서 찾습니다(PlaceRecordContentWriter). */
  tags: string[];
  visitConditions: string[];
  photos: string[];
  visibility: RecordVisibility;
  /** 저장할 때의 기기 위치. 새 기록이면 장소 모듈이 가게와 VISIT_RADIUS_METERS 안인지 다시 확인합니다(브라우저에 보관하지 않음). */
  deviceLocation?: { latitude: number; longitude: number } | null;
};

/**
 * 지도 마커 종류입니다. 맛객 핀: other·subscribed(발견), own(내 기록). 기호 마커(내 지도): liked(가볼 곳),
 * visited(기록 없는 다녀온 곳: 빠른 저장했거나 기록을 지운 곳).
 */
export type MapKind = "other" | "subscribed" | "liked" | "own" | "visited";
/** 해시 주소의 첫 마디로 올 수 있는 화면 이름입니다(app/navigation이 주소를 읽을 때 이 목록에 없으면 home으로 봅니다). */
export const SCREENS = [
  "home",
  "map",
  "mymap",
  "register",
  "my",
  "place",
  "profile",
  "notifications",
  "diary",
  "saved",
  "subscriptions",
  "taster-recommendations",
  "settings",
  "profile-edit",
  "intro",
  "recent",
  "feed",
  "tasters",
  "wallet",
  "drafts",
  "disliked",
  "blocked",
  "policy",
] as const;
export type Screen = (typeof SCREENS)[number];

/**
 * 목록 줄의 대표 사진입니다. 내 기록 사진(내 기록이 있는 줄은 한마디도 내 기록이라 같은 기록의 사진, components/PlaceQuote) → 서버가 고른
 * 사진(대표 기록 → 내 기록 → 그 장소의 다른 기록) 순서이고, 모두 없으면 undefined입니다(PlaceThumb가 fallback에 따라 음식 그림이나
 * "사진 없음" 칸으로 채움). 내 사진은 서버가 줄마다 mine에 담아 보내므로 따로 찾지 않습니다(2026-12-22 점검 7번).
 */
export function placePhoto(
  place: Pick<PlaceSummary, "photo"> & Partial<Pick<PlaceSummary, "mine">>,
): string | undefined {
  return place.mine?.photo ?? place.photo ?? undefined;
}
