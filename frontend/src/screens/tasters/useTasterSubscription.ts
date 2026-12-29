import { useCallback, useEffect, useRef, useState } from "react";
import { useAppData } from "../../app/AppData";
import { applyToSubscription, useSubscriptionChanged } from "../../app/subscriptionChanges";
import { getTasterSubscription } from "../../services/community";
import type { ActiveSubscription } from "../../models/community";

type State = { tasterId: string; subscription: ActiveSubscription | null; status: "loaded" | "failed" };

/**
 * 맛객 프로필의 구독 상태(구독 상태 줄 · "구독 중" 버튼의 관리 시트)에 쓸, 그 맛객 한 명에 대한 내 구독입니다(2026-12-22: 그동안 구독
 * 전체를 받아 그 안에서 찾음). 구독 중인지는 구독 ID 묶음(useAppData().subscriptionIds)으로 바로 알고, 구독 중일 때만 그 맛객 한 건을
 * 서버에 묻습니다(GET /subscriptions/tasters/{id}). 구독을 바꾸면 알려 준 값(app/subscriptionChanges)으로 고치고 다시 묻지 않습니다.
 *
 * - isSubscribed: 구독 ID 묶음에 있는지(버튼 "구독 중"·"구독하기"를 고름)
 * - subscription: 받아 둔 구독. 아직 받는 중이거나 못 받았으면 null입니다.
 * - isFailed: 구독 중인데 그 구독을 못 받았는지. 프로필이 "다시 불러오기"(retry)를 보여 줍니다.
 * tasterId가 null이면(내 프로필) 묻지 않습니다.
 */
export function useTasterSubscription(tasterId: string | null) {
  const { accessToken, subscriptionIds } = useAppData();
  const isSubscribed = !!tasterId && subscriptionIds.includes(tasterId);
  const [state, setState] = useState<State | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!tasterId || !isSubscribed) return;
    // 구독을 바꾼 뒤 알려 준 값으로 이미 맞춰 두었으면(묶음에 막 들어와 이 효과가 다시 돎) 또 묻지 않습니다.
    const known = stateRef.current;
    if (known?.tasterId === tasterId && known.status === "loaded" && known.subscription) return;
    let active = true;
    getTasterSubscription(accessToken, tasterId)
      .then((latest) => {
        if (active) setState({ tasterId, subscription: latest.subscription, status: "loaded" });
      })
      .catch(() => {
        if (active) setState({ tasterId, subscription: null, status: "failed" });
      });
    return () => {
      active = false;
    };
  }, [accessToken, tasterId, isSubscribed, round]);

  useSubscriptionChanged((change) => {
    if (!tasterId) return;
    setState((current) => {
      if (change.tasterId === tasterId) return { tasterId, subscription: change.subscription, status: "loaded" };
      if (current?.tasterId !== tasterId || !current.subscription) return current;
      return { ...current, subscription: applyToSubscription(current.subscription, change) };
    });
  });

  const retry = useCallback(() => setRound((value) => value + 1), []);
  const current = isSubscribed && state?.tasterId === tasterId ? state : null;
  return {
    isSubscribed,
    subscription: current?.subscription ?? null,
    isFailed: current?.status === "failed",
    retry,
  };
}
