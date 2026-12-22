import { useCallback } from "react";
import { useAppData } from "../../app/AppData";
import { applyToSubscription, useSubscriptionChanged } from "../../app/subscriptionChanges";
import { useCursorList } from "../../hooks/useCursorList";
import { getSubscriptionPage } from "../../services/community";
import type { ActiveSubscription, SubscriptionPage } from "../../models/community";
import type { SubscriptionFilter } from "./SubscriptionsManageScreen";

const subscriptionIdOf = (item: ActiveSubscription) => item.subscriptionId;

/**
 * 구독 관리 "내가 구독한 맛객" 목록(보드 16-01)을 서버가 구독 종류로 거르고 최근에 구독한 것부터 20명씩 나눠 주는 대로 받습니다
 * (서버 SubscriptionService.subscriptions, hooks/useCursorList, 2026-12-22: 그동안 구독 전체를 받아 화면에서 거르고 20명씩 그림).
 * 칩이 바뀌면 첫 묶음부터 다시 받고, 받은 줄의 맛객 프로필(이름·사진·구독자·기록 수)은 그 맛객만 물어 받아 둡니다.
 *
 * 구독 관리 시트에서 해지·해지 예약·유료로 바꾸기를 하면(app/subscriptionChanges) 목록을 다시 받지 않고 알려 준 그 한 건으로 그 줄만
 * 고치거나 뺍니다(거른 종류와 달라졌거나 끝났으면 뺌). 새로 구독하는 일은 이 화면에서 생기지 않으므로(구독 선택은 맛객 프로필·맛객
 * 탭에서 엶) 받아 둔 줄에 없는 구독은 넣지 않습니다. hasSubscriptions가 false면(구독 ID 묶음이 비었음) 묻지 않습니다.
 */
export function useSubscribedList(filter: SubscriptionFilter, hasSubscriptions: boolean) {
  const { accessToken, actions } = useAppData();
  const { requestTasters } = actions;
  const received = useCallback(
    (items: ActiveSubscription[]) => {
      const ids = items.filter((item) => !item.hiddenByReports).map((item) => item.targetAccountId);
      if (ids.length) requestTasters(ids);
    },
    [requestTasters],
  );
  const list = useCursorList<ActiveSubscription, SubscriptionPage>({
    key: hasSubscriptions ? filter : "",
    fetchPage: (cursor, signal) => getSubscriptionPage(accessToken, filter === "all" ? null : filter, cursor, signal),
    idOf: subscriptionIdOf,
    onReceived: received,
  });
  const { update } = list;

  useSubscriptionChanged((change) =>
    update(({ first, items }) => ({
      first,
      items: items.flatMap((item) => {
        const next = applyToSubscription(item, change);
        return next && (filter === "all" || next.subscriptionType === filter) ? [next] : [];
      }),
    })),
  );

  return list;
}
