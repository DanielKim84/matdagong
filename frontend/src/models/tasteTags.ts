import type { TasteTag } from "./community";

/** 취향 태그 분류(음식 종류·맛·특징·카페·디저트·여행·나들이·뷰·분위기·"누구와 · 언제"·매장 이용)입니다. */
export type TasteTagGroup = TasteTag["tagGroup"];

export const TASTE_TAG_GROUP_LABELS: Record<TasteTagGroup, string> = {
  CUISINE: "음식 종류",
  TASTE: "맛·특징",
  CAFE: "카페·디저트",
  TRAVEL: "여행·나들이",
  MOOD: "뷰·분위기",
  OCCASION: "누구와 · 언제",
  VISIT: "매장 이용",
};

export type TasteTagGroupInfo = { id: TasteTagGroup; label: string; hint: string; limit: number };

/**
 * 피하고 싶은 조건(매장 이용 VISIT 분류) 한도입니다(불편한 것은 원하는 만큼). 아래 VISIT 분류 한도이자 프로필 편집 AvoidTagsTab의 한도입니다.
 * 기록 한 건의 매장 이용은 record/recordModel.ts MAX_VISIT_CONDITIONS(5)로 따로 막습니다.
 */
export const MAX_AVOID_TAGS = 10;

/**
 * 분류의 표시 순서·이름·안내·한 분류에서 고를 수 있는 수입니다. 한도는 서버 공통 모듈(matdagong-common)의
 * TasteTagGroup.maxSelections와 같게 둡니다(커뮤니티 모듈이 프로필 저장 때 같은 값으로 다시 검사하고, 장소 모듈은 기록
 * 태그의 전체 수만 봄). 음식 종류·맛·카페처럼 뚜렷한 분류는 5개, 한 가게에 여러 개가 함께 맞기 쉬운 분위기 분류
 * (여행·뷰·"누구와 · 언제")는 10개입니다.
 * 가입 취향 단계·프로필 편집·기록하기가 모두 이 값을 써서 가입 때 고른 태그가 설정 화면에서도 그대로 이어집니다.
 */
export const TASTE_TAG_GROUPS: readonly TasteTagGroupInfo[] = [
  { id: "CUISINE", label: TASTE_TAG_GROUP_LABELS.CUISINE, hint: "즐겨 찾는 음식을 골라요.", limit: 5 },
  { id: "TASTE", label: TASTE_TAG_GROUP_LABELS.TASTE, hint: "좋아하는 맛과 특징이에요.", limit: 5 },
  { id: "CAFE", label: TASTE_TAG_GROUP_LABELS.CAFE, hint: "자주 가는 카페와 좋아하는 디저트예요.", limit: 5 },
  { id: "TRAVEL", label: TASTE_TAG_GROUP_LABELS.TRAVEL, hint: "여행·나들이 길에 찾는 맛집 스타일이에요.", limit: 10 },
  { id: "MOOD", label: TASTE_TAG_GROUP_LABELS.MOOD, hint: "좋아하는 풍경과 분위기를 골라요.", limit: 10 },
  { id: "OCCASION", label: TASTE_TAG_GROUP_LABELS.OCCASION, hint: "누구와, 어떤 때 가는지 골라요.", limit: 10 },
  {
    id: "VISIT",
    label: TASTE_TAG_GROUP_LABELS.VISIT,
    hint: "이 조건이 있는 맛집은 내 목록과 지도에서 빼요.",
    limit: MAX_AVOID_TAGS,
  },
];

export function isTasteTagGroup(value: unknown): value is TasteTagGroup {
  return TASTE_TAG_GROUPS.some((group) => group.id === value);
}

/**
 * 취향 태그(프로필)로 고르는 분류입니다. 매장 이용(VISIT)을 뺀 모든 분류이고, 가입 취향 단계(04-03)와 프로필 편집 취향 태그(15-03)가
 * 함께 씁니다. 맛객이 스스로 고르던 분야(식당·카페)는 없앴으므로(2026-12-11) 모든 분류를 보여 주고, 많아 보이지 않게 분류별로
 * 접어 둡니다(TasteTagPicker). 서버 UserProfileService가 같은 기준(VISIT이 아닌 분류)으로 다시 확인합니다.
 */
export const PROFILE_TASTE_GROUPS: readonly TasteTagGroup[] = [
  "CUISINE",
  "TASTE",
  "CAFE",
  "TRAVEL",
  "MOOD",
  "OCCASION",
];

/** 기록하기에서 태그 묶음을 정하는 가게 종류(식당·카페)입니다. 가게 분류로만 정합니다(record/recordModel initialFoodKind). */
export type FoodKind = "RESTAURANT" | "CAFE_DESSERT";

/** 가게 종류별로 기록하기에 보이는 분류입니다. 여행·뷰·"누구와 · 언제"는 어느 가게에나 보입니다. */
const GROUPS_BY_FOOD_KIND: Record<FoodKind, readonly TasteTagGroup[]> = {
  RESTAURANT: ["CUISINE", "TASTE", "TRAVEL", "MOOD", "OCCASION"],
  CAFE_DESSERT: ["CAFE", "TRAVEL", "MOOD", "OCCASION"],
};

/** 피하고 싶은 조건으로 고를 수 있는 태그(매장 이용 중 피하는 이유가 될 수 있는 것, visitRole AVOID·BOTH)인지 봅니다. */
export function isAvoidableVisitTag(tag: TasteTag): boolean {
  return tag.tagGroup === "VISIT" && (tag.visitRole === "AVOID" || tag.visitRole === "BOTH");
}

/** 발견 필터로 찾을 수 있는 태그(매장 이용 중 찾아가는 이유가 될 수 있는 것, visitRole SEEK·BOTH)인지 봅니다. */
export function isSeekableVisitTag(tag: TasteTag): boolean {
  return tag.tagGroup === "VISIT" && (tag.visitRole === "SEEK" || tag.visitRole === "BOTH");
}

/** 기록하기에서 이 가게 종류에 보이는 태그 분류입니다(태그 노출과 거르기가 같은 기준을 쓰도록). VISIT(매장 이용)는 들어 있지 않습니다. */
export function groupsForFoodKind(kind: FoodKind): readonly TasteTagGroup[] {
  return GROUPS_BY_FOOD_KIND[kind];
}

/** 고른 태그 중 사전에 있고 이 가게 종류에 보이는 분류의 것만 남깁니다(기록하기의 보관한 입력·수정할 기록, 가게를 바꿨을 때). */
export function filterTagsForFoodKind(tags: string[], kind: FoodKind, options: TasteTag[]): string[] {
  const visibleGroups = groupsForFoodKind(kind);
  return tags.filter((name) => options.some((tag) => tag.name === name && visibleGroups.includes(tag.tagGroup)));
}

/** 묶음을 알 수 없는 태그(태그 사전을 아직 못 받았거나 사전에서 빠진 이름)를 모아 맨 뒤에 보여 줄 묶음 열쇠입니다. */
const OTHER_TAG_GROUP = "OTHER";

export type TagGroupSection = { key: TasteTagGroup | typeof OTHER_TAG_GROUP; label: string; tags: string[] };

/**
 * 태그를 사전의 분류 순서대로 묶습니다(맛집 상세 "이런 스타일이에요", 맛객 프로필·프로필 편집의 취향 태그).
 * groupOf가 분류를 모르는 태그는 버리지 않고 "기타"로 맨 뒤에 둡니다. 빈 묶음은 뺍니다.
 */
export function groupTagsByDictionary(
  tags: string[],
  groupOf: (tag: string) => TasteTagGroup | undefined,
): TagGroupSection[] {
  const sections: TagGroupSection[] = [
    ...TASTE_TAG_GROUPS.map((group) => ({
      key: group.id,
      label: group.label,
      tags: tags.filter((tag) => groupOf(tag) === group.id),
    })),
    { key: OTHER_TAG_GROUP, label: "기타", tags: tags.filter((tag) => !groupOf(tag)) },
  ];
  return sections.filter((section) => section.tags.length > 0);
}
