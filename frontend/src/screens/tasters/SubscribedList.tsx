import { useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import ListMore from "../../components/ListMore";
import { EmptyState, Skeleton } from "../../components/ui";
import type { ActiveSubscription } from "../../models/community";
import SubscriptionManageSheet from "./SubscriptionManageSheet";
import SubscriptionPlan from "./SubscriptionPlan";
import type { SubscriptionFilter } from "./SubscriptionsManageScreen";
import TasterCard from "./TasterCard";
import { cardStatsOf, subscribedTaster } from "./tasterData";
import { useSubscribedList } from "./useSubscribedList";

/**
 * 내가 구독 중인 맛객 목록(보드 16-01): 공통 사람 카드(TasterCard: 닉네임 · 점수 / 구독자·기록 / 활동 지역)에 마지막 줄로
 * "유료 구독/무료 구독" 알약(해지 예약한 유료면 회색 시계 "해지 예약" 알약도)과 유료면 날짜("다음 연장 날짜", 해지 예약이면 "만료 날짜")를 둡니다.
 * filter로 무료·유료만 골라 보고(서버가 거르고 20명씩 나눠 줌, useSubscribedList), 줄을 누르면 관리 시트(SubscriptionManageSheet)를 엽니다.
 * 구독이 하나도 없는지는 구독 ID 묶음(useAppData().subscriptionIds)으로 알아 묻지 않고 바로 안내합니다.
 */
export default function SubscribedList({ filter = "all" }: { filter?: SubscriptionFilter }) {
  const app = useAppData();
  const [managing, setManaging] = useState<ActiveSubscription | null>(null);
  const hasSubscriptions = app.subscriptionIds.length > 0;
  const list = useSubscribedList(filter, hasSubscriptions);

  if (!hasSubscriptions) {
    return (
      <EmptyState
        icon="people"
        title="아직 구독한 맛객이 없어요"
        message="취향이 맞는 맛객을 구독하면 새 기록을 피드에서 모아 볼 수 있어요."
        action={{ label: "맛객 둘러보기", onClick: () => go("tasters") }}
      />
    );
  }
  if (list.status === "loading") return <Skeleton shape="row" count={3} label="구독 정보를 불러오고 있어요…" />;
  if (list.status === "failed" && !list.items.length) {
    return (
      <EmptyState
        tone="error"
        title="구독 정보를 불러오지 못했어요"
        message={RETRY_LATER_MESSAGE}
        action={{ label: "다시 불러오기", onClick: list.retry }}
      />
    );
  }
  // 칩으로 거른 종류만 없을 때도 빈 목록 대신 안내를 둡니다(내 맛집 모음의 칩과 같음).
  if (!list.items.length && !list.hasMore) {
    return <EmptyState icon="people" title={`${filter === "FREE" ? "무료" : "유료"}로 구독한 맛객이 없어요`} />;
  }

  return (
    <>
      <ul className="r-tasters-list">
        {list.items.map((subscription) => {
          const taster = subscribedTaster(app.tasterById, subscription);
          return (
            <li key={subscription.subscriptionId}>
              <TasterCard
                taster={taster}
                stats={cardStatsOf(app.tasterById.get(subscription.targetAccountId))}
                footer={<SubscriptionPlan subscription={subscription} />}
                onClick={() => setManaging(subscription)}
                label={`${taster.tasterName} 구독 관리`}
              />
            </li>
          );
        })}
      </ul>
      <ListMore
        hasMore={list.hasMore}
        onMore={list.loadMore}
        itemCount={list.items.length}
        isLoading={list.isLoadingMore}
        isFailed={list.isMoreFailed}
      />

      {managing && (
        <SubscriptionManageSheet
          subscription={managing}
          taster={subscribedTaster(app.tasterById, managing)}
          // 가려진 맛객은 프로필이 열리지 않으므로 프로필 보기를 두지 않습니다(해지는 그대로).
          hasProfileLink={!managing.hiddenByReports}
          onClose={() => setManaging(null)}
        />
      )}
    </>
  );
}
