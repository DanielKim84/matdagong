/** 맛객 탭·맛객 프로필·구독 관리가 함께 쓰는 맛객 목록 계산, 표시 문구, 구독 해지(예약)·예약 취소 확인입니다. */
import type { useNotificationDialog } from "../../components/NotificationDialog";
import { matchesAllWords, searchWords } from "../../utils/search";
import type { ActiveSubscription, MyProfile } from "../../models/community";
import type { Place, Taster } from "../../models/place";
import { regionContains, regionLabel, regionsOverlap } from "../../models/region";
import { compareByTrust } from "../../models/trust";
import { DAY_MS, formatDotDate, parseTime } from "../../utils/format";
import { distanceMeters, type Coordinates } from "../../utils/geo";
import { profileCoverFor } from "../../utils/profileMedia";

/** 맛객이 남긴 기록 하나: 장소와 그 장소에 남긴 맛객의 글 */
export type TasterRecord = { place: Place; entry: Taster };

type TasterStats = { count: number };

export type TasterFocusFilter = "ALL" | "RESTAURANT" | "CAFE_DESSERT";

/**
 * 맛객 탭의 지역 조건(분야 조건과 함께 큰 추천 카드 · 맛객 목록이 모두 따름): 전체 지역 · 내 주변(지금 위치 가까이에 기록) ·
 * 내 지역(프로필에 등록한 내 활동 지역) · 여행·드라이브 맛객
 */
export type TasterScope = "ALL" | "NEARBY" | "MY_AREA" | "TRAVEL";

/**
 * 범위를 거를 때 필요한 값. 내 주변은 position, 내 지역은 myAreas(내 활동 지역 목록)가 있어야 거를 수 있습니다.
 * myArea는 화면 문구에 쓰는 내 지역 이름("마포구 · 연남동")이고, 활동 지역이 없으면 null입니다.
 */
export type ScopeContext = { places: Place[]; position: Coordinates | null; myArea: string | null; myAreas: string[] };

/** 내 지역 이름표: 활동 지역 짧은 이름을 " · "로 잇습니다. 여행 위주이거나 지역이 없으면 null입니다. */
export function myAreaLabel(profile: Pick<MyProfile, "activityScope" | "activityRegions"> | null): string | null {
  if (!profile || profile.activityScope === "TRAVEL" || !profile.activityRegions.length) return null;
  return profile.activityRegions.map(regionLabel).join(" · ");
}

/** 맛객 둘러보기 정렬: 구독자 많은 순 · 취향 맞는 순(믿고 가는 맛객 → 신뢰 % → 취향 %) · 기록 많은 순 */
export type BrowseSort = "SUBSCRIBERS" | "TASTE" | "RECORDS";

/** "내 주변"으로 볼 거리(m). 이 안에 공개 기록이 있는 맛객을 내 주변 맛객으로 봅니다. */
const NEARBY_RADIUS_METERS = 5_000;
export const NEARBY_RADIUS_KM = NEARBY_RADIUS_METERS / 1000;

/** 시각이 없거나 읽을 수 없는 기록은 가장 오래된 것으로 칩니다. */
function recordedTime(value?: string | null): number {
  return parseTime(value) ?? 0;
}

/** 넘긴 장소 중 이 맛객이 남긴 기록을 최근 순으로 모읍니다(공개 범위는 넘긴 목록을 따름). 시각이 없는 기록은 뒤로 보냅니다. */
export function recordsOf(places: Place[], isAuthor: (tasterId: string) => boolean): TasterRecord[] {
  return places
    .flatMap((place) => {
      const entry = place.tasters.find((taster) => isAuthor(taster.tasterId));
      return entry ? [{ place, entry }] : [];
    })
    .sort((left, right) => recordedTime(right.entry.recordedAt) - recordedTime(left.entry.recordedAt));
}

/** 맛객별 기록 수를 한 번에 셉니다. */
export function statsByTaster(places: Place[]): Map<string, TasterStats> {
  const stats = new Map<string, TasterStats>();
  places.forEach((place) => {
    place.tasters.forEach((taster) => {
      const current = stats.get(taster.tasterId) ?? { count: 0 };
      current.count += 1;
      stats.set(taster.tasterId, current);
    });
  });
  return stats;
}

function isTraveler(taster: Taster): boolean {
  return taster.activityScope === "TRAVEL" || taster.activityScope === "BOTH";
}

/** 여행·드라이브 맛객이 한 명이라도 있는지 봅니다. 없으면 지역 고르기에서 그 항목을 숨깁니다. */
export function hasTravelers(tasters: Taster[]): boolean {
  return tasters.some(isTraveler);
}

/** 조건에 맞는 장소에 공개 기록을 남긴 맛객별 기록 수입니다. */
function countRecords(places: Place[], isIn: (place: Place) => boolean): Map<string, number> {
  const counts = new Map<string, number>();
  places
    .filter(isIn)
    .forEach((place) =>
      place.tasters
        .filter((taster) => taster.visibility !== "PRIVATE")
        .forEach((taster) => counts.set(taster.tasterId, (counts.get(taster.tasterId) ?? 0) + 1)),
    );
  return counts;
}

/**
 * 내 주변·내 지역 범위 안에 남긴 맛객별 기록 수입니다. 맛객이 적어 둔 지역 글자보다 실제 기록 위치를 먼저 봅니다.
 * 전체·여행이거나 위치·내 지역을 아직 모르면 undefined입니다.
 */
function scopeRecordCounts(scope: TasterScope, context: ScopeContext): Map<string, number> | undefined {
  const { places, position, myAreas } = context;
  if (scope === "NEARBY" && position)
    return countRecords(places, (place) => distanceMeters(position, place) <= NEARBY_RADIUS_METERS);
  if (scope === "MY_AREA" && myAreas.length)
    return countRecords(places, (place) => myAreas.some((area) => regionContains(area, place.address)));
  return undefined;
}

/**
 * 이 맛객이 범위에 드는지. 내 지역은 내 활동 지역 중 한 곳에 기록이 있거나, 맛객의 활동 지역 중 한 곳이 내 활동 지역과 겹치는
 * 맛객(여행 위주 제외)입니다. "서울"처럼 넓게 고른 지역은 그 안의 "마포구"와도 겹칩니다(models/region의 regionsOverlap).
 */
function isInScope(
  taster: Taster,
  scope: TasterScope,
  counts: Map<string, number> | undefined,
  myAreas: string[],
): boolean {
  if (scope === "TRAVEL") return isTraveler(taster);
  const recordCount = counts?.get(taster.tasterId) ?? 0;
  if (scope === "NEARBY") return recordCount > 0;
  if (scope === "MY_AREA")
    return (
      recordCount > 0 ||
      (taster.activityScope !== "TRAVEL" &&
        (taster.activityRegions ?? []).some((region) => myAreas.some((area) => regionsOverlap(region, area))))
    );
  return true;
}

/** 고른 분야(식당·카페·디저트)를 다루는 맛객인지. 둘 다 다루는 맛객은 어느 분야에도 듭니다. */
function matchesFocus(taster: Taster, focus: TasterFocusFilter): boolean {
  return focus === "ALL" || taster.tasterFocus === focus || taster.tasterFocus === "BOTH";
}

/**
 * 고른 지역·분야에 맞는 맛객을 고른 정렬로 줄 세웁니다. 기록 많은 순은 내 주변·내 지역이면 그 안에 남긴 기록 수를 먼저 봅니다.
 * 기준이 같으면 구독자 많은 순 → 전체 기록 많은 순으로 잇습니다.
 */
export function filterBrowseTasters(
  tasters: Taster[],
  scope: TasterScope,
  focus: TasterFocusFilter,
  sort: BrowseSort,
  stats: Map<string, TasterStats>,
  context: ScopeContext,
): Taster[] {
  const counts = scopeRecordCounts(scope, context);
  const areaCountOf = (taster: Taster) => counts?.get(taster.tasterId) ?? 0;
  const totalCountOf = (taster: Taster) => recordCountOf(taster, stats);
  const bySubscribers = (left: Taster, right: Taster) =>
    (right.subscriberCount ?? 0) - (left.subscriberCount ?? 0) || totalCountOf(right) - totalCountOf(left);
  const compare: Record<BrowseSort, (left: Taster, right: Taster) => number> = {
    SUBSCRIBERS: bySubscribers,
    TASTE: (left, right) => compareByTrust(left, right) || bySubscribers(left, right),
    RECORDS: (left, right) =>
      areaCountOf(right) - areaCountOf(left) || totalCountOf(right) - totalCountOf(left) || bySubscribers(left, right),
  };
  return tasters
    .filter((taster) => isInScope(taster, scope, counts, context.myAreas) && matchesFocus(taster, focus))
    .sort(compare[sort]);
}

/**
 * 맛객 줄의 "기록 N곳" 알약에 쓸 수를 셉니다. 내 주변·내 지역이면 그 안에 남긴 기록 수(기록순이 먼저 보는 수와 같음),
 * 아니면 전체 기록 수라 알약의 수와 기록순 정렬이 어긋나지 않습니다.
 */
export function recordCounter(
  scope: TasterScope,
  stats: Map<string, TasterStats>,
  context: ScopeContext,
): (taster: Taster) => number {
  const counts = scopeRecordCounts(scope, context);
  return (taster) => (counts ? (counts.get(taster.tasterId) ?? 0) : recordCountOf(taster, stats));
}

/**
 * 닉네임·소개·지역·취향 태그에 검색어가 들어간 맛객입니다(보드 08-02). keyword는 소문자로 다듬어 넘깁니다.
 * 이름으로 찾는 일이 가장 많아 닉네임에 검색어가 든 맛객을 먼저, 그 안에서는 맛객 탭 추천순(compareByTrust: 믿고 가는 맛객 →
 * 신뢰 % → 취향 % → 입맛 다름)으로 줄 세웁니다.
 */
export function searchTasters(tasters: Taster[], keyword: string): Taster[] {
  if (!searchWords(keyword).length) return [];
  // 띄어 쓴 단어마다 닉네임 · 소개 · 활동 지역 · 취향 태그 중 어딘가에 맞아야 합니다("서울 맛객", 보드 08-02).
  // 활동 지역은 카드에 보이는 글자(activityLabel: "여행·드라이브", "마포구 · 여행")도 넣어 "여행"으로도 찾게 합니다.
  const isNameMatch = (taster: Taster) => matchesAllWords([taster.tasterName], keyword);
  return tasters
    .filter((taster) =>
      matchesAllWords(
        [taster.tasterName, taster.intro, ...(taster.activityRegions ?? []), activityLabel(taster), ...tagsOf(taster)],
        keyword,
      ),
    )
    .sort((left, right) => Number(isNameMatch(right)) - Number(isNameMatch(left)) || compareByTrust(left, right));
}

/** 전체 기록 수입니다. 지도에 받은 공개 장소에서 센 수이고, 받은 기록이 없으면 0입니다. */
function recordCountOf(taster: Taster, stats: Map<string, TasterStats>): number {
  return stats.get(taster.tasterId)?.count ?? 0;
}

/**
 * 사람 카드(TasterCard) 2줄 "구독자 N명 · 기록 N곳"의 수입니다. 구독 관리 두 화면이 씁니다(맛객 탭은 고른 지역 안 기록 수라
 * recordCounter를 따로 씀). 맛객 목록(tasterById)에 없는 사람이면 null이라 카드가 "아직 공개 기록이 없어요"를 보여 줍니다.
 */
export function cardStatsOf(
  known: Taster | undefined,
  stats: Map<string, TasterStats>,
): { subscriberCount: number; recordCount: number } | null {
  return known ? { subscriberCount: known.subscriberCount ?? 0, recordCount: recordCountOf(known, stats) } : null;
}

/** 대표 배경 사진 한 장(올린 첫 장, 없으면 맛객별 기본 배경)입니다. */
export function coverOf(taster: Taster): string {
  return profileCoverFor(taster.tasterId, taster.profileCoverUrls?.[0]);
}

/** 프로필 위쪽에서 넘겨 볼 배경 사진들입니다. 올린 사진이 없으면 기본 배경 한 장입니다. */
export function coversOf(taster: Taster): string[] {
  const uploaded = taster.profileCoverUrls?.filter(Boolean) ?? [];
  return uploaded.length ? uploaded.map((url) => profileCoverFor(taster.tasterId, url)) : [coverOf(taster)];
}

/** 소개가 없으면 기본 문구를 보여 줄 소개 한 줄입니다. */
export function introOf(taster: Taster): string {
  return taster.intro?.trim() || "맛있는 장소를 찾아 기록하고 있어요.";
}

/** 맛객 분야 이름표입니다. 모르면 null이라 칩을 그리지 않습니다. */
export function focusLabel(focus?: Taster["tasterFocus"]): string | null {
  if (focus === "RESTAURANT") return "식당";
  if (focus === "CAFE_DESSERT") return "카페·디저트";
  if (focus === "BOTH") return "식당·카페";
  return null;
}

/** "망원동 · 연남동", "마포구 · 여행", "여행·드라이브"처럼 활동 지역(최대 3곳)을 짧게 씁니다. */
export function activityLabel(taster: Taster): string | null {
  const region = (taster.activityRegions ?? []).map(regionLabel).join(" · ");
  if (taster.activityScope === "TRAVEL") return "여행·드라이브";
  if (taster.activityScope === "BOTH") return region ? `${region} · 여행` : "동네·여행";
  return region || null;
}

/** 맛객의 공개 취향 태그(프로필 태그)입니다. 장소 기록에서만 알게 된 맛객은 빈 목록입니다. */
export function tagsOf(taster: Taster): string[] {
  return taster.profileTags ?? [];
}

/** 종료일까지 남은 날짜(오늘 끝나면 0). 종료일이 없으면 null */
export function daysLeft(endAt: string | null): number | null {
  const end = parseTime(endAt);
  if (end === null) return null;
  return Math.max(0, Math.ceil((end - Date.now()) / DAY_MS));
}

/**
 * "무료 · 기간 제한 없음", "유료 1개월 · 2026.12.27 자동 연장", 해지 예약이면 "유료 1개월 · 2026.12.27까지 (D-12)".
 * 정식 결제 전(0원)이라 지금은 무료라는 안내는 이 줄에 넣지 않습니다(구독 관리 시트의 남은 기간 상자가 알리고, 넣으면 줄이 꺾임, 2026-12-04).
 */
export function planLabel(
  subscription: Pick<ActiveSubscription, "subscriptionType" | "termMonths" | "endAt" | "autoRenew">,
): string {
  if (subscription.subscriptionType === "FREE") return "무료 · 기간 제한 없음";
  const term = `유료 ${subscription.termMonths ?? 0}개월`;
  if (!subscription.endAt) return term;
  if (subscription.autoRenew) return `${term} · ${formatDotDate(subscription.endAt)} 자동 연장`;
  const left = daysLeft(subscription.endAt);
  return `${term} · ${formatDotDate(subscription.endAt)}까지${left !== null ? ` (D-${left})` : ""}`;
}

/** 구독한 맛객의 프로필입니다. 맛객 목록에 없는 계정이면 구독 기록의 이름과 기본 그림으로 채웁니다. */
export function subscribedTaster(
  tasterById: Map<string, Taster>,
  subscription: Pick<ActiveSubscription, "targetAccountId" | "targetNickname">,
): Taster {
  return (
    tasterById.get(subscription.targetAccountId) ?? {
      tasterId: subscription.targetAccountId,
      tasterName: subscription.targetNickname,
      avatar: "",
      avatarVariant: 1,
      note: "",
    }
  );
}

/** 내 프로필은 맛객 목록에 없을 수 있어 내 프로필 정보로 맛객 모양을 만듭니다. */
export function tasterFromProfile(profile: MyProfile, nickname: string, subscriberCount: number): Taster {
  return {
    tasterId: profile.accountId,
    tasterName: nickname,
    avatar: profile.profileImgUrl ?? "",
    avatarVariant: profile.avatarVariant,
    note: "",
    intro: profile.intro ?? undefined,
    profileCoverUrls: profile.profileCoverUrls,
    tasterFocus: profile.tasterFocus,
    activityScope: profile.activityScope,
    activityRegions: profile.activityRegions,
    profileTags: profile.profileTags,
    subscriberCount,
  };
}

type ConfirmDialog = ReturnType<typeof useNotificationDialog>["confirm"];

/** 해지 예약한 유료 구독인지(종료일까지 이용하고 끝남). */
export function isEndReserved(subscription: Pick<ActiveSubscription, "subscriptionType" | "autoRenew">): boolean {
  return subscription.subscriptionType === "PAID" && !subscription.autoRenew;
}

/**
 * 무료 구독을 유료로 바꿀지 묻습니다(구독 관리 시트). 유료로 바꾸면 무료 자리가 비어 다른 맛객 한 명을 무료로 구독할 수
 * 있습니다. 정식 결제 전이라 0원이고 1개월씩 자동 연장됩니다(PRELAUNCH_PAID_TERM_MONTHS).
 */
export function confirmUpgradeToPaid(confirm: ConfirmDialog, tasterName: string): Promise<boolean> {
  return confirm({
    title: "유료 구독으로 바꿀까요?",
    message: `${tasterName} 맛객을 유료로 구독하면 무료 자리가 비어 다른 맛객 한 명을 무료로 구독할 수 있어요. 정식 결제 전까지는 무료이고 1개월마다 자동 연장돼요.`,
    tone: "info",
    icon: "crown",
    confirmLabel: "유료로 바꾸기",
  });
}

/** 해지 예약 취소를 묻습니다(맛객 프로필의 "구독 중"과 구독 관리 시트가 같이 씀). 취소하기로 하면 true입니다. */
export function confirmResumeSubscription(confirm: ConfirmDialog, tasterName: string): Promise<boolean> {
  return confirm({
    title: "해지 예약을 취소할까요?",
    message: `${tasterName} 맛객 유료 구독이 같은 기간으로 다시 자동 연장돼요.`,
    tone: "info",
    icon: "undo",
    confirmLabel: "예약 취소",
  });
}

/**
 * 구독 해지를 묻습니다(맛객 프로필의 "구독 중"과 구독 관리 시트가 같이 씀). 해지하지 않으면 null입니다.
 * - 무료 구독: 바로 끝난다고 묻습니다.
 * - 유료 구독: 결제한 구독료는 환불하지 않아 바로 끝내지 않고 해지 예약(다음 자동 결제만 멈춤, 종료일까지 이용)으로 묻고,
 *   이어서 "끝나면 무료 구독으로 이어 갈까요?"를 묻습니다. 무료 구독은 한 명만이라 다른 맛객을 무료로 구독 중이면 그 구독이
 *   종료일에 풀린다고 알려 줍니다(서버 SubscriptionService.expireEndedSubscriptions가 바꿈).
 */
export async function askEndSubscription(
  confirm: ConfirmDialog,
  tasterName: string,
  subscription: Pick<ActiveSubscription, "subscriptionType" | "endAt" | "priceAmount">,
  currentFree?: Pick<ActiveSubscription, "targetNickname">,
): Promise<{ freeAfterEnd: boolean } | null> {
  if (subscription.subscriptionType === "FREE" || !subscription.endAt) {
    const isAccepted = await confirm({
      title: "구독을 해지할까요?",
      message: `${tasterName} 맛객의 새 기록 알림과 구독 피드 표시가 멈춰요.`,
      tone: "warning",
      icon: "user",
      confirmLabel: "구독 해지",
    });
    return isAccepted ? { freeAfterEnd: false } : null;
  }
  const endDay = formatDotDate(subscription.endAt);
  const isReserved = await confirm({
    title: "유료 구독을 해지할까요?",
    // 정식 결제 전(0원) 구독은 낸 돈이 없어 환불 안내를 빼습니다.
    message:
      subscription.priceAmount > 0
        ? "다음 자동 결제만 멈추고, 이용 종료일까지는 그대로 이용할 수 있어요. 결제한 구독료는 환불되지 않아요."
        : "다음 자동 연장만 멈추고, 이용 종료일까지는 그대로 이용할 수 있어요.",
    detail: { label: "이용 종료일", value: endDay },
    tone: "warning",
    icon: "crown",
    confirmLabel: "해지 예약",
  });
  if (!isReserved) return null;
  const freeAfterEnd = await confirm({
    title: "끝나면 무료 구독으로 이어 갈까요?",
    message: currentFree
      ? `지금 ${currentFree.targetNickname} 맛객을 무료로 구독 중이에요. 무료 구독은 한 명만이라 ${endDay}에 ${currentFree.targetNickname} 맛객의 무료 구독을 풀고 ${tasterName} 맛객을 무료로 이어 가요.`
      : `${endDay} 뒤에도 ${tasterName} 맛객의 공개 콘텐츠를 계속 받아볼 수 있어요.`,
    tone: "info",
    icon: "heart",
    confirmLabel: "무료로 이어 가기",
    cancelLabel: "이어 가지 않기",
  });
  return { freeAfterEnd };
}
