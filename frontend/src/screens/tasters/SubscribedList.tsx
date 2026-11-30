import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import TasterAvatar from "../../components/TasterAvatar";
import { EmptyState } from "../../components/ui";
import { useListPage } from "../../hooks/useListPage";
import type { ActiveSubscription } from "../../models/community";
import { formatDotDate } from "../../utils/format";
import SubscriptionManageSheet from "./SubscriptionManageSheet";
import type { SubscriptionFilter } from "./SubscriptionsManageScreen";
import { subscribedTaster } from "./tasterData";

/**
 * 내가 구독 중인 맛객 목록(보드 16-01): 큰 얼굴 · 이름 · "유료 구독/무료 구독"과 초록 "활성" 알약 · 유료면 날짜 줄 · >.
 * 유료 날짜 줄은 자동 연장이면 "다음 연장: 날짜", 해지 예약이면 보드처럼 "만료: 날짜"입니다.
 * filter로 무료·유료만 골라 보고, 줄을 누르면 관리 시트(SubscriptionManageSheet)를 엽니다.
 */
export default function SubscribedList({ filter = "all" }: { filter?: SubscriptionFilter }) {
  const app = useAppData();
  const [managing, setManaging] = useState<ActiveSubscription | null>(null);
  const shown = app.subscriptions.filter(
    (subscription) => filter === "all" || subscription.subscriptionType === filter,
  );
  const page = useListPage(shown, filter);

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
      <div className="r-tasters-list">
        {page.shown.map((subscription) => {
          const taster = subscribedTaster(app.tasterById, subscription);
          const isFree = subscription.subscriptionType === "FREE";
          return (
            <button
              type="button"
              className="r-row r-tasters-sub-row"
              key={subscription.subscriptionId}
              onClick={() => setManaging(subscription)}
              aria-label={`${taster.tasterName} 구독 관리`}
            >
              <TasterAvatar taster={taster} className="r-tasters-avatar r-tasters-avatar--lg" />
              <span className="r-row__copy">
                <b>{taster.tasterName}</b>
                <span className="r-tasters-sub-row__pills">
                  <em className={isFree ? "is-free" : "is-paid"}>{isFree ? "무료 구독" : "유료 구독"}</em>
                  <em className="is-active">활성</em>
                </span>
                {!isFree && subscription.endAt && (
                  <small>
                    {subscription.autoRenew ? "다음 연장" : "만료"}: {formatDotDate(subscription.endAt)}
                  </small>
                )}
              </span>
              <Icon name="chevron" />
            </button>
          );
        })}
      </div>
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
