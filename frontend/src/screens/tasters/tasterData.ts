/**
 * 맛객 탭·맛객 프로필·구독 관리가 함께 쓰는 표시 문구와 구독 해지(예약)·예약 취소 확인입니다. 맛객 탭 목록의 거르기·줄 세우기·검색은
 * 서버가 합니다(커뮤니티 TasterService.browse, 2026-12-18 점검 1번).
 */
import type { useNotificationDialog } from "../../components/NotificationDialog";
import {
  DEFAULT_INTRO,
  HIDDEN_TASTER_NAME,
  type ActiveSubscription,
  type MyProfile,
  type SubscriptionSlot,
  type TasterKind,
} from "../../models/community";
import type { PlaceSummary, RecordSummary, Taster } from "../../models/place";
import { regionLabel } from "../../models/region";
import { DAY_MS, formatDotDate, parseTime, withDirectionParticle } from "../../utils/format";
import { profileCoverFor } from "../../utils/profileMedia";
import { PLACE_RULES } from "../../models/appRules";

/** 맛객이 남긴 기록 하나: 장소와 그 장소에 남긴 맛객의 글 */
export type TasterRecord = { place: PlaceSummary; entry: RecordSummary };

/** 내 지역 이름표: 활동 지역 짧은 이름을 " · "로 잇습니다. 여행 위주이거나 지역이 없으면 null입니다. */
export function myAreaLabel(profile: Pick<MyProfile, "activityScope" | "activityRegions"> | null): string | null {
  if (!profile || profile.activityScope === "TRAVEL" || !profile.activityRegions.length) return null;
  return profile.activityRegions.map(regionLabel).join(" · ");
}

/**
 * "내 주변"으로 볼 거리(km). 이 안에 공개 기록이 있는 맛객을 내 주변 맛객으로 봅니다. 서버가 같은 값(shared/app-rules.json
 * place.nearbyRadiusMeters, 장소 모듈 TasterRecordCounts)으로 세고, 화면은 안내 문구("5km")에만 씁니다.
 */
export const NEARBY_RADIUS_KM = PLACE_RULES.nearbyRadiusMeters / 1000;

/** 내 기록 목록 줄(서버가 기록한 때 최신순으로 보냄, MyPlaceService.list RECORD)을 내 기록으로 바꿉니다(내 프로필, 나만 보기 포함). */
export function myRecordsOf(places: PlaceSummary[]): TasterRecord[] {
  return places.flatMap((place) => (place.mine ? [{ place, entry: place.mine }] : []));
}

/** 맛객별 목록 줄(서버가 최신순으로 보냄, PlaceBrowseService.byTaster)을 그 맛객의 기록으로 바꿉니다. 줄의 lead가 그 맛객의 기록입니다. */
export function tasterRecordsOf(places: PlaceSummary[]): TasterRecord[] {
  return places.flatMap((place) => (place.lead ? [{ place, entry: place.lead }] : []));
}

/**
 * 사람 카드(TasterCard) 2줄 "구독자 N명 · 기록 N곳"의 수입니다. 구독 관리 두 화면이 씁니다(맛객 탭은 고른 지역 안 기록 수를 따로 씀).
 * 받아 둔 맛객 프로필(app/useTasterProfiles)에 없는 사람이면(받는 중·가려짐) null이라 카드가 "아직 공개 기록이 없어요"를 보여 줍니다.
 */
export function cardStatsOf(known: Taster | undefined): { subscriberCount: number; recordCount: number } | null {
  return known ? { subscriberCount: known.subscriberCount ?? 0, recordCount: known.publicRecordCount ?? 0 } : null;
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
  return taster.intro?.trim() || DEFAULT_INTRO;
}

/** 맛객 분야(서버가 공개 기록으로 정한 TasterView.kind) 이름표입니다. 공개 기록이 없어 모르면 null이라 그리지 않습니다. */
export function focusLabel(kind: TasterKind | null | undefined): string | null {
  if (kind === "RESTAURANT") return "식당";
  if (kind === "CAFE_DESSERT") return "카페·디저트";
  if (kind === "BOTH") return "식당·카페";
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

/**
 * 구독한 맛객의 프로필입니다. 받아 둔 프로필에 없으면(받는 중·탈퇴) 구독 기록의 이름과 기본 그림으로 채우고, 신고로 가려진 맛객이면
 * "임시로 가려진 맛객"으로 둡니다(서버가 프로필을 주지 않음).
 */
export function subscribedTaster(
  tasterById: ReadonlyMap<string, Taster>,
  subscription: Pick<ActiveSubscription, "targetAccountId" | "targetNickname" | "hiddenByReports">,
): Taster {
  return (
    tasterById.get(subscription.targetAccountId) ?? {
      tasterId: subscription.targetAccountId,
      tasterName: subscription.hiddenByReports ? HIDDEN_TASTER_NAME : subscription.targetNickname,
      avatar: "",
      avatarVariant: 1,
      note: "",
    }
  );
}

/** 내 프로필은 맛객 정보를 받기 전에도 보이도록 내 프로필 정보로 맛객 모양을 만듭니다. */
export function tasterFromProfile(profile: MyProfile, nickname: string, subscriberCount: number): Taster {
  return {
    tasterId: profile.accountId,
    tasterName: nickname,
    avatar: profile.profileImgUrl ?? "",
    avatarVariant: profile.avatarVariant,
    note: "",
    intro: profile.intro ?? undefined,
    profileCoverUrls: profile.profileCoverUrls,
    activityScope: profile.activityScope,
    activityRegions: profile.activityRegions,
    profileTags: profile.profileTags,
    subscriberCount,
  };
}

type ConfirmDialog = ReturnType<typeof useNotificationDialog>["confirm"];
type ChooseDialog = ReturnType<typeof useNotificationDialog>["choose"];

/**
 * "끝나면 무료로 이어 가기"를 걸어 둔 다른 유료 구독입니다(무료 자리는 하나라 많아야 하나, 구독 ID 묶음의 freeAfterEnd). 없으면 undefined입니다.
 * 새 무료 구독 신청 · 다른 구독의 이어 가기를 고르면 서버가 이 예약을 풉니다(SubscriptionService.clearFreeAfterEnd).
 * 말없이 풀리지 않게 확인창이 두 맛객 이름으로 무엇이 바뀌는지 말합니다(2026-12-11 · 12-14 사용자 결정).
 */
export function reservedFreeAfterEnd(
  freeAfterEnd: SubscriptionSlot | null,
  exceptSubscriptionId?: string,
): SubscriptionSlot | undefined {
  return freeAfterEnd && freeAfterEnd.subscriptionId !== exceptSubscriptionId ? freeAfterEnd : undefined;
}

/** 이어 가기 예약이 풀리는 맛객에 대한 한 문장입니다: 해지 예약만 남아 종료일에 끝납니다. */
export function reservedFreeAfterEndEnds(reserved: Pick<SubscriptionSlot, "targetNickname">): string {
  return `${reserved.targetNickname} 맛객은 해지 예약만 남아 종료일에 끝나요.`;
}

/** 해지 예약한 유료 구독인지(종료일까지 이용하고 끝남). */
export function isEndReserved(subscription: Pick<ActiveSubscription, "subscriptionType" | "autoRenew">): boolean {
  return subscription.subscriptionType === "PAID" && !subscription.autoRenew;
}

/**
 * 무료 구독을 유료로 바꿀지 묻습니다(구독 관리 시트). 유료로 바꾸면 무료 자리가 비어 다른 맛객 한 명을 무료로 구독할 수
 * 있습니다. 판매 중인 가장 짧은 기간(termMonths)으로 자동 연장되고, 정식 결제 전이라 요금은 받지 않습니다.
 */
export function confirmUpgradeToPaid(confirm: ConfirmDialog, tasterName: string, termMonths: number): Promise<boolean> {
  return confirm({
    title: "유료 구독으로 바꿀까요?",
    message: `${tasterName} 맛객을 유료로 구독하면 무료 자리가 비어 다른 맛객 한 명을 무료로 구독할 수 있어요. 정식 결제 전까지는 무료이고 ${termMonths}개월마다 자동 연장돼요.`,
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
 *   종료일에 풀린다고 알려 주고(서버 SubscriptionService.expireEndedSubscriptions가 바꿈), 다른 유료 구독에 걸어 둔 이어 가기가
 *   풀리는 것도 알려 줍니다. 이 창을 바깥 · Esc로 닫으면 해지 예약도 하지 않습니다("이어 가지 않기" 버튼만 무료 없이 해지 예약).
 */
export async function askEndSubscription(
  { confirm, choose }: { confirm: ConfirmDialog; choose: ChooseDialog },
  tasterName: string,
  subscription: Pick<ActiveSubscription, "subscriptionId" | "subscriptionType" | "endAt" | "priceAmount">,
  slots: { free: SubscriptionSlot | null; freeAfterEnd: SubscriptionSlot | null },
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
  const currentFree = slots.free;
  const freeNote = currentFree
    ? `지금 무료로 구독 중인 ${currentFree.targetNickname} 맛객은 ${endDay}에 무료 구독이 풀려요.`
    : "";
  const reserved = reservedFreeAfterEnd(slots.freeAfterEnd, subscription.subscriptionId);
  // 이미 다른 맛객(A)에 이어 가기를 걸어 뒀으면 "바꿀까요?"로 묻고 두 이름으로 무엇이 바뀌는지 말합니다(2026-12-14 사용자 결정).
  const freeAfterEnd = await choose(
    reserved
      ? {
          title: "무료로 이어 갈 맛객을 바꿀까요?",
          message: [
            `지금은 ${reserved.targetNickname} 맛객 유료 구독이 끝나면 무료로 이어 가기로 해 뒀어요.`,
            `무료는 한 명만이라 ${withDirectionParticle(tasterName)} 바꾸면 ${reservedFreeAfterEndEnds(reserved)}`,
            freeNote,
          ]
            .filter(Boolean)
            .join(" "),
          tone: "warning",
          icon: "heart",
          confirmLabel: `${withDirectionParticle(tasterName)} 바꾸기`,
          cancelLabel: "이어 가지 않기",
        }
      : {
          title: "끝나면 무료 구독으로 이어 갈까요?",
          message: currentFree
            ? `지금 ${currentFree.targetNickname} 맛객을 무료로 구독 중이에요. 무료 구독은 한 명만이라 ${endDay}에 ${currentFree.targetNickname} 맛객의 무료 구독을 풀고 ${tasterName} 맛객을 무료로 이어 가요.`
            : `${endDay} 뒤에도 ${tasterName} 맛객의 공개 콘텐츠를 계속 받아볼 수 있어요.`,
          tone: "info",
          icon: "heart",
          confirmLabel: "무료로 이어 가기",
          cancelLabel: "이어 가지 않기",
        },
  );
  // 닫으면(null) 해지 예약도 하지 않습니다(2026-12-11 사용자 결정).
  return freeAfterEnd === null ? null : { freeAfterEnd };
}
