import { useEffect, useRef } from "react";
import type { ActiveSubscription, SubscriptionMarks, TasterSubscription } from "../models/community";

/**
 * 구독 한 건이 바뀌었음을 앱 안에 알리는 길입니다(2026-12-22, 내 장소의 app/myPlaceChanges와 같은 방식). 구독·해지·해지 예약·유료로
 * 바꾸기가 끝나면 전체 목록을 다시 받지 않고, 바뀐 그 맛객의 구독 한 건(GET /subscriptions/tasters/{id})만 다시 물어 알립니다.
 * - ID 묶음(app/useCommunity의 구독 ID 묶음)은 applyToMarks로 고칩니다.
 * - 열려 있는 구독 관리 목록(screens/tasters/useSubscribedList)과 맛객 프로필의 구독(screens/tasters/useTasterSubscription)은
 *   applyToSubscription으로 그 줄만 고칩니다.
 *
 * 다른 맛객의 무료 구독을 풀고 바꾸면 그 맛객 구독도 끝나므로(SubscriptionService.replaceFreeSubscription), 바꾸기 전 무료 자리의
 * 맛객이 바꾼 뒤 무료 자리에 없고 이번 맛객도 아니면 끝난 것으로 봅니다(endedTasterIds). 무료 구독은 해지·교체로만 끝나고 유료로
 * 바꾸기는 이번 맛객에게만 일어나기 때문입니다. "끝나면 무료로 이어 가기" 자리는 응답의 freeAfterEnd로 바꿉니다.
 */
export type SubscriptionChange = TasterSubscription & { tasterId: string; endedTasterIds: string[] };

const SUBSCRIPTION_CHANGED_EVENT = "matdagong:subscription-changed";

/** 바뀌기 전 ID 묶음과 그 맛객을 다시 물은 응답으로 알릴 변경을 만듭니다. */
export function subscriptionChangeOf(
  tasterId: string,
  latest: TasterSubscription,
  before: SubscriptionMarks,
): SubscriptionChange {
  const previousFree = before.free?.targetAccountId;
  const isPreviousFreeEnded =
    !!previousFree && previousFree !== tasterId && previousFree !== latest.free?.targetAccountId;
  return { ...latest, tasterId, endedTasterIds: isPreviousFreeEnded ? [previousFree] : [] };
}

/** 그 구독이 바뀌었다고 알립니다. 서버에 저장하고 그 맛객을 다시 물은 뒤 부릅니다. */
export function notifySubscriptionChanged(change: SubscriptionChange) {
  window.dispatchEvent(new CustomEvent<SubscriptionChange>(SUBSCRIPTION_CHANGED_EVENT, { detail: change }));
}

/** 구독이 바뀔 때마다 handler를 부릅니다. handler는 그릴 때마다 새로 만들어도 됩니다(마지막 것을 부름). */
export function useSubscriptionChanged(handler: (change: SubscriptionChange) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    const listener = (event: Event) => handlerRef.current((event as CustomEvent<SubscriptionChange>).detail);
    window.addEventListener(SUBSCRIPTION_CHANGED_EVENT, listener);
    return () => window.removeEventListener(SUBSCRIPTION_CHANGED_EVENT, listener);
  }, []);
}

/**
 * ID 묶음에 변경을 반영합니다. 새로 구독한 맛객은 맨 앞(최근에 구독한 것부터인 서버 순서), 이미 있던 맛객(해지 예약·유료로 바꾸기)은
 * 제자리에 두고, 끝난 맛객은 뺍니다. 무료 자리 둘은 응답 값으로 바꿉니다.
 */
export function applyToMarks(marks: SubscriptionMarks, change: SubscriptionChange): SubscriptionMarks {
  const { tasterId, subscription } = change;
  const kept = (ids: string[]) => ids.filter((id) => !change.endedTasterIds.includes(id));
  let tasterIds = kept(marks.tasterIds);
  if (!subscription) tasterIds = tasterIds.filter((id) => id !== tasterId);
  else if (!tasterIds.includes(tasterId)) tasterIds = [tasterId, ...tasterIds];
  return {
    tasterIds,
    free: change.free,
    freeAfterEnd: change.freeAfterEnd,
  };
}

/** 받아 둔 구독 한 건에 변경을 반영합니다. 끝났으면 null입니다. */
export function applyToSubscription(
  subscription: ActiveSubscription,
  change: SubscriptionChange,
): ActiveSubscription | null {
  if (subscription.targetAccountId === change.tasterId) return change.subscription;
  if (change.endedTasterIds.includes(subscription.targetAccountId)) return null;
  return { ...subscription, freeAfterEnd: subscription.subscriptionId === change.freeAfterEnd?.subscriptionId };
}
