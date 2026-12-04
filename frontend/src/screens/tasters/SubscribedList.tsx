import { useMemo, useState } from "react";
import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import { EmptyState } from "../../components/ui";
import { useListPage } from "../../hooks/useListPage";
import type { ActiveSubscription } from "../../models/community";
import { formatDotDate } from "../../utils/format";
import SubscriptionManageSheet from "./SubscriptionManageSheet";
import type { SubscriptionFilter } from "./SubscriptionsManageScreen";
import TasterCard from "./TasterCard";
import { cardStatsOf, statsByTaster, subscribedTaster } from "./tasterData";

/**
 * 내가 구독 중인 맛객 목록(보드 16-01): 공통 사람 카드(TasterCard: 닉네임 · 점수 / 구독자·기록 / 활동 지역)에 마지막 줄로
 * "유료 구독/무료 구독" 알약(해지 예약한 유료면 노란 "해지 예약" 알약도)과 유료면 날짜("다음 연장 날짜", 해지 예약이면 "만료 날짜")를 둡니다.
 * filter로 무료·유료만 골라 보고, 줄을 누르면 관리 시트(SubscriptionManageSheet)를 엽니다.
 */
export default function SubscribedList({ filter = "all" }: { filter?: SubscriptionFilter }) {
  const app = useAppData();
  const [managing, setManaging] = useState<ActiveSubscription | null>(null);
  const shown = app.subscriptions.filter(
    (subscription) => filter === "all" || subscription.subscriptionType === filter,
  );
  const page = useListPage(shown, filter);
  const stats = useMemo(() => statsByTaster(app.places), [app.places]);

  if (!app.subscriptions.length) {
    return (
      <EmptyState
        icon="user"
        title="아직 구독한 맛객이 없어요"
        message="취향이 맞는 맛객을 구독하면 새 기록을 피드에서 모아 볼 수 있어요."
        action={{ label: "맛객 찾아보기", onClick: () => go("tasters"), variant: "primary" }}
      />
    );
  }
  // 칩으로 거른 종류만 없을 때도 빈 목록 대신 안내를 둡니다(내 맛집 모음의 칩과 같음).
  if (!shown.length) {
    return <EmptyState icon="user" title={`${filter === "FREE" ? "무료" : "유료"}로 구독한 맛객이 없어요`} />;
  }

  return (
    <>
      <ul className="r-tasters-list">
        {page.shown.map((subscription) => {
          const taster = subscribedTaster(app.tasterById, subscription);
          const isFree = subscription.subscriptionType === "FREE";
          return (
            <li key={subscription.subscriptionId}>
              <TasterCard
                taster={taster}
                stats={cardStatsOf(app.tasterById.get(subscription.targetAccountId), stats)}
                footer={
                  <span className="r-tasters-row__plan">
                    <em className={isFree ? "is-free" : "is-paid"}>{isFree ? "무료 구독" : "유료 구독"}</em>
                    {/* 이 목록은 늘 지금 구독 중인 것만 받으므로 "활성"은 붙이지 않고, 끝나도록 예약한 유료 구독만 알립니다. */}
                    {!isFree && !subscription.autoRenew && (
                      <em className="is-ending">
                        <Icon name="clock" />
                        해지 예약
                      </em>
                    )}
                    {!isFree && subscription.endAt && (
                      <small>
                        {subscription.autoRenew ? "다음 연장" : "만료"} {formatDotDate(subscription.endAt)}
                      </small>
                    )}
                  </span>
                }
                onClick={() => setManaging(subscription)}
                label={`${taster.tasterName} 구독 관리`}
              />
            </li>
          );
        })}
      </ul>
      <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />

      {managing && (
        <SubscriptionManageSheet
          subscription={managing}
          taster={subscribedTaster(app.tasterById, managing)}
          onClose={() => setManaging(null)}
        />
      )}
    </>
  );
}
