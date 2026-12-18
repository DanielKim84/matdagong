import { isMyTaster, type Place, type RecommendedMenu, type Taster } from "../../models/place";
import { groupTagsByDictionary, isTasteTagGroup, type TagGroupSection, type TagLimits } from "../../models/tasteTags";
import { compareByTrust } from "../../models/trust";
import { formatWon } from "../../utils/format";

/** 맛집 상세(PlaceDetailScreen)와 그 하위 부품이 쓰는 맛객 기록 정렬·표시·사진 모으기 계산입니다. */

/** 맛집 상세에서 다루는 맛객 기록 한 건입니다. 내 기록은 tasterId가 MY_TASTER_ID입니다. */
export type PlaceRecord = Taster;

/** 사진 보기에 넘기는 사진 한 장. 누가 찍은 어떤 메뉴인지 함께 보여 줍니다. */
export type PlacePhoto = {
  src: string;
  record: PlaceRecord;
  /** 메뉴 사진이면 "메뉴명 · 가격" */
  caption?: string;
  /** 메뉴에 붙은 사진인지(대표·배경 사진과 구분) */
  isMenu?: boolean;
  /** 메뉴 사진이면 메뉴 이름과 가격(사진 크게 보기에서 크게 보여 줌) */
  menuName?: string;
  menuPrice?: number;
};

/** 이름이 있는 추천 메뉴만 돌려줍니다(빈 줄로 저장된 메뉴는 상세에 그리지 않음). */
export function recordMenus(record: PlaceRecord): RecommendedMenu[] {
  return (record.menus ?? []).filter((menu) => menu.name?.trim());
}

/**
 * 한 맛객의 취향 태그를 서버가 준 분류 순서대로 묶습니다("이런 스타일이에요", PlaceTasterRecord). 매장 이용 정보(VISIT)는 보드 09-04처럼
 * 위치 칸의 "맛객이 남긴 이용 정보"(PlaceInfo)가 따로 보여 주므로 여기에 넣지 않습니다.
 * 분류는 기록에 태그마다 저장된 값(tagGroups)을 씁니다. 장소 모듈이 분류 없는 태그를 받지 않으므로(DB도 막음)
 * 태그 사전을 다시 찾지 않습니다.
 */
export function recordTagGroups(record: PlaceRecord, tagLimits: TagLimits): TagGroupSection[] {
  return groupTagsByDictionary(
    record.tags ?? [],
    (tag) => {
      const saved = record.tagGroups?.[tag];
      return isTasteTagGroup(saved) && saved !== "VISIT" ? saved : undefined;
    },
    tagLimits,
  );
}

/** 내 피하고 싶은 조건 하나를 이 맛집의 맛객 몇 명 중 몇 명이 골랐는지입니다(PlaceInfo 안내). */
type AvoidedConditionCount = { condition: string; picked: number; total: number };

/**
 * 내 피하고 싶은 조건 중 이 맛집에서 한 명이라도 고른 것을 많이 고른 순으로 돌려줍니다. 빼는 기준(서버 app-settings의 avoidRuleText, 관리자 "운영 설정")에
 * 못 미쳐 목록에 남은 맛집에서 "왜 보이는지" 알리려고 씁니다. 서버 AvoidedPlaces와 같게 공개 기록만 셉니다(신고로 가린 맛객의
 * 기록은 응답에 이미 없음). 한 사람은 한 맛집에 기록이 하나뿐이라 기록 수가 곧 맛객 수입니다.
 */
export function avoidedConditionCounts(place: Place, excluded: string[]): AvoidedConditionCount[] {
  const records = place.tasters.filter((record) => record.visibility !== "PRIVATE");
  return excluded
    .map((condition) => ({
      condition,
      picked: records.filter((record) => record.visitConditions?.some((picked) => picked === condition)).length,
      total: records.length,
    }))
    .filter((count) => count.picked > 0)
    .sort((left, right) => right.picked - left.picked);
}

/**
 * 장소의 맛객 기록을 정렬합니다.
 * 내 기록 → 구독 중인 맛객 → 신뢰·취향 점수(compareByTrust) → 구독자 수 → 이름 순입니다.
 */
export function placeRecords(place: Place, subscribedIds: string[]): PlaceRecord[] {
  const rank = (record: PlaceRecord) => (isMyTaster(record) ? 2 : subscribedIds.includes(record.tasterId) ? 1 : 0);
  return [...place.tasters].sort(
    (left, right) =>
      rank(right) - rank(left) ||
      compareByTrust(left, right) ||
      (right.subscriberCount ?? 0) - (left.subscriberCount ?? 0) ||
      left.tasterName.localeCompare(right.tasterName, "ko"),
  );
}

/** 고른 맛객 기록의 사진과 메뉴 사진을 한 줄로 모읍니다. 같은 주소의 사진은 한 번만 넣습니다. */
export function collectPhotos(record: PlaceRecord): PlacePhoto[] {
  const seen = new Set<string>();
  const photos: PlacePhoto[] = [];
  const add = (photo: PlacePhoto) => {
    if (!photo.src || seen.has(photo.src)) return;
    seen.add(photo.src);
    photos.push(photo);
  };
  (record.photos ?? []).forEach((src) => add({ src, record }));
  recordMenus(record).forEach((menu) =>
    add({
      src: menu.photo,
      record,
      isMenu: true,
      menuName: menu.name,
      menuPrice: menu.price,
      caption: [menu.name, formatWon(menu.price)].filter(Boolean).join(" · "),
    }),
  );
  return photos;
}

/** "맛집 사진"(보드 09-03)에 보여 줄 모든 맛객의 대표 사진(메뉴 사진 제외)입니다. 같은 주소의 사진은 한 번만 넣습니다. */
export function placeGalleryPhotos(records: PlaceRecord[]): PlacePhoto[] {
  const seen = new Set<string>();
  return records
    .flatMap((record) => collectPhotos(record).filter((photo) => !photo.isMenu))
    .filter((photo) => {
      if (seen.has(photo.src)) return false;
      seen.add(photo.src);
      return true;
    });
}

/** 사진 보기에서 몇 번째 사진인지 찾습니다(사진 주소는 고정 주소라 그대로 비교). 없으면 -1입니다. */
export function photoIndexOf(photos: PlacePhoto[], src?: string): number {
  if (!src) return -1;
  return photos.findIndex((photo) => photo.src === src);
}

/** 위도·경도가 숫자이고 (0, 0)이 아닌지 봅니다. 좌표가 비어 0으로 온 장소는 지도에 그리지 않습니다. */
export function hasCoordinates(place: Pick<Place, "latitude" | "longitude">): boolean {
  return (
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}
