import type { TagGroupLimit, TasteTag } from "./community";

/** 취향 태그 분류(음식 종류·맛·특징·카페·디저트·여행·나들이·뷰·분위기·"누구와·언제"·매장 이용)입니다. */
export type TasteTagGroup = TasteTag["tagGroup"];

export const TASTE_TAG_GROUP_LABELS: Record<TasteTagGroup, string> = {
  CUISINE: "음식 종류",
  TASTE: "맛·특징",
  CAFE: "카페·디저트",
  TRAVEL: "여행·나들이",
  MOOD: "뷰·분위기",
  OCCASION: "누구와·언제",
  VISIT: "매장 이용",
};

export type TasteTagGroupInfo = { id: TasteTagGroup; label: string; hint: string };

/**
 * 분류의 이름·안내입니다(DB에는 없고 화면만 씀). 화면에 늘어놓는 순서는 서버가 태그 사전과 함께 주는 groups 순서
 * (커뮤니티 DB taste_tag_groups.sort_order, sortGroupsByCatalog)이고, 이 배열 순서는 태그 사전을 아직 못 받았을 때만 씁니다.
 * 한 분류에서 고를 수 있는 수도 관리자가 정해 서버가 태그 사전과 함께 줍니다(TagLimits, app/usePublicInfo).
 */
export const TASTE_TAG_GROUPS: readonly TasteTagGroupInfo[] = [
  { id: "CUISINE", label: TASTE_TAG_GROUP_LABELS.CUISINE, hint: "즐겨 찾는 음식을 골라요." },
  { id: "TASTE", label: TASTE_TAG_GROUP_LABELS.TASTE, hint: "좋아하는 맛과 특징을 골라요." },
  { id: "CAFE", label: TASTE_TAG_GROUP_LABELS.CAFE, hint: "자주 가는 카페와 좋아하는 디저트를 골라요." },
  { id: "TRAVEL", label: TASTE_TAG_GROUP_LABELS.TRAVEL, hint: "여행·나들이 때 찾는 맛집을 골라요." },
  { id: "MOOD", label: TASTE_TAG_GROUP_LABELS.MOOD, hint: "좋아하는 풍경과 분위기를 골라요." },
  { id: "OCCASION", label: TASTE_TAG_GROUP_LABELS.OCCASION, hint: "누구와, 어떤 때 가는지 골라요." },
  { id: "VISIT", label: TASTE_TAG_GROUP_LABELS.VISIT, hint: "가게를 이용할 때의 조건을 골라요." },
];

/**
 * 분류별 고를 수 있는 수(서버 TagGroupLimit)와 서버가 준 분류 순서(order, 0부터)입니다. 아직 못 받은 분류는 없습니다(그때는 태그
 * 사전도 없어 고를 칩이 없음). profile은 프로필 취향 태그(매장 이용은 피하고 싶은 조건), record는 기록 한 건입니다.
 */
export type TagLimits = Partial<Record<TasteTagGroup, TagGroupLimit & { order: number }>>;

/** 태그 사전 응답의 groups(DB taste_tag_groups.sort_order 순)를 분류별로 찾기 쉽게 바꿉니다. 받은 순서는 order로 남깁니다. */
export function limitsByGroup(groups: TagGroupLimit[]): TagLimits {
  return Object.fromEntries(groups.map((group, order) => [group.tagGroup, { ...group, order }]));
}

/**
 * 분류를 서버가 준 순서(관리자가 "태그 관리"에서 바꾸는 taste_tag_groups.sort_order)로 늘어놓습니다. 가입 취향 단계·프로필 편집·
 * 기록하기·태그 묶음이 모두 이 순서를 써서 가입 때 고른 태그가 설정 화면에서도 같은 순서로 이어집니다. 서버 순서를 모르는
 * 분류(태그 사전을 아직 못 받음)는 뒤에 TASTE_TAG_GROUPS 순서로 둡니다.
 */
export function sortGroupsByCatalog(groups: readonly TasteTagGroup[], limits: TagLimits): TasteTagGroup[] {
  const rank = (group: TasteTagGroup) =>
    limits[group]?.order ?? TASTE_TAG_GROUPS.length + TASTE_TAG_GROUPS.findIndex((info) => info.id === group);
  return [...groups].sort((left, right) => rank(left) - rank(right));
}

/** 이 분류에서 고를 수 있는 수입니다. 아직 못 받았으면 0입니다. */
export function tagLimitOf(limits: TagLimits, group: TasteTagGroup, use: "profile" | "record"): number {
  const limit = limits[group];
  if (!limit) return 0;
  return use === "profile" ? limit.profileMax : limit.recordMax;
}

export function isTasteTagGroup(value: unknown): value is TasteTagGroup {
  return TASTE_TAG_GROUPS.some((group) => group.id === value);
}

/**
 * 취향 태그(프로필)로 고르는 분류입니다. 매장 이용(VISIT)을 뺀 모든 분류이고, 가입 취향 단계(04-03)와 프로필 편집 취향 태그(15-03)가
 * 함께 씁니다. 식당·카페 구분 없이 모든 분류를 보여 주고, 많아 보이지 않게 분류별로
 * 접어 둡니다(TasteTagPicker). 서버 UserProfileService가 같은 기준(VISIT이 아닌 분류, ProfileModels.PROFILE_TAG_GROUPS)으로 다시 확인합니다.
 * 관리자가 바꾸는 값이 아니라 코드 규칙입니다: 분류 코드는 DB CHECK로 고정이라 관리자는 분류 안의 태그만 더하고 고치며, "매장 이용은
 * 취향이 아니라 피하고 싶은 조건"은 분류의 뜻 자체라 서버와 함께 코드로 지킵니다. 순서는 서버 순서(sortGroupsByCatalog)입니다.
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

/**
 * 발견·맛객 탭의 분야 고르기 값입니다(전체 또는 가게 종류 하나, 서버 DiscoverFocus · TasterFocus). 칩은 components/FilterChips FocusChip입니다.
 * 맛객 탭에서 둘 다(반반)인 맛객은 어느 분야에도 듭니다.
 */
export type FoodFocus = "ALL" | FoodKind;

/**
 * 가게 종류별로 기록하기에 보이는 분류입니다. 여행·뷰·"누구와·언제"는 어느 가게에나 보입니다.
 * 관리자가 바꾸는 값이 아니라 코드 규칙입니다: 음식 종류·맛은 식당, 카페·디저트는 카페라는 분류의 뜻으로 정한 짝이고(분류 코드는
 * DB CHECK로 고정), 가게 종류도 가게 분류로만 정합니다(isCafeCategory). 순서는 서버 순서(sortGroupsByCatalog)입니다.
 */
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
 * 태그를 서버가 준 분류 순서(sortGroupsByCatalog)대로 묶습니다(맛집 상세 "이런 스타일이에요", 맛객 프로필·가입 맛객 보기의 취향 태그).
 * groupOf가 분류를 모르는 태그는 버리지 않고 "기타"로 맨 뒤에 둡니다. 빈 묶음은 뺍니다.
 */
export function groupTagsByDictionary(
  tags: string[],
  groupOf: (tag: string) => TasteTagGroup | undefined,
  limits: TagLimits,
): TagGroupSection[] {
  const groupIds = TASTE_TAG_GROUPS.map((group) => group.id);
  const sections: TagGroupSection[] = [
    ...sortGroupsByCatalog(groupIds, limits).map((group) => ({
      key: group,
      label: TASTE_TAG_GROUP_LABELS[group],
      tags: tags.filter((tag) => groupOf(tag) === group),
    })),
    { key: OTHER_TAG_GROUP, label: "기타", tags: tags.filter((tag) => !groupOf(tag)) },
  ];
  return sections.filter((section) => section.tags.length > 0);
}
