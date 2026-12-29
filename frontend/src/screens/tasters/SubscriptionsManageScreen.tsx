import { useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import type { IconName } from "../../components/Icon";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { subscriptionCounts } from "../../models/community";
import IncomingList from "./IncomingList";
import SubscribedList from "./SubscribedList";

type Tab = "subscribed" | "incoming";
/** 내가 구독한 맛객 목록의 칩(전체 · 무료 · 유료). 값은 구독 종류(subscriptionType)와 같습니다. */
export type SubscriptionFilter = "all" | "FREE" | "PAID";

const FILTERS: { value: SubscriptionFilter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "FREE", label: "무료" },
  { value: "PAID", label: "유료" },
];

// 말머리 아이콘은 나 탭 바로 가기 줄과 같은 그림입니다(2026-12-04).
const INTRO: Record<Tab, { title: string; message: string; icon: IconName }> = {
  subscribed: { title: "내가 구독한 맛객", message: "관심 있는 맛객의 소식을 구독해 보세요.", icon: "people" },
  incoming: { title: "나를 구독한 사람", message: "내 소식을 받아 보는 구독자예요.", icon: "user-plus" },
};

/**
 * 구독 관리(보드 16-01 #subscriptions, 16-02 #subscriptions/incoming): 두 화면은 따로 된 화면이고 큰 제목과 설명 아래
 * 내가 구독한 맛객은 전체 · 무료 · 유료 칩과 맛객 줄, 나를 구독한 사람은 유료·무료 구독자 수 상자와 줄입니다.
 * 두 화면 모두 나 탭 바로 가기 줄에서 따로 엽니다(나를 구독한 사람은 알림의 "새 구독자"에서도 엶). 보드의 "만료됨" 칩은 서버가 끝난 구독을 주지 않아 아직 두지 않습니다.
 */
export default function SubscriptionsManageScreen({ routeId }: { routeId: string }) {
  const app = useAppData();
  const tab: Tab = routeId === "incoming" ? "incoming" : "subscribed";
  const [filter, setFilter] = useState<SubscriptionFilter>("all");
  // 칩의 수는 구독 ID 묶음으로 셉니다(목록과 서버 조건이 같고, 무료는 한 명뿐). 목록은 칩마다 서버가 20명씩 나눠 줍니다.
  const counts = subscriptionCounts(app.subscriptionIds, app.freeSubscription);

  return (
    <main className="r-screen r-tasters-manage">
      <TopBar title={INTRO[tab].title} fallback="my" variant="plain" />
      <div className="r-tasters-body">
        <PageIntro title={INTRO[tab].title} message={INTRO[tab].message} icon={INTRO[tab].icon} />

        {/* 칩의 수(구독 ID 묶음)·나를 구독한 사람은 커뮤니티 정보와 함께 받으므로 그 처음 불러오기 상태를 봅니다. 내가 구독한 맛객 목록의 불러오는 중·실패는 SubscribedList가 그립니다. */}
        {app.communityStatus === "loading" ? (
          <Skeleton shape="row" count={3} label="구독 정보를 불러오고 있어요…" />
        ) : app.communityStatus === "failed" ? (
          <EmptyState
            tone="error"
            title="구독 정보를 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{
              label: "다시 불러오기",
              onClick: () => void app.actions.refreshCommunity().catch(() => undefined),
            }}
          />
        ) : tab === "subscribed" ? (
          <>
            {/* 구독한 맛객이 없어도 칩과 수(전체 (0))는 늘 둡니다. 빈 안내는 아래 목록(SubscribedList)이 보여 줍니다. */}
            <div className="r-chips r-chips--list" role="group" aria-label="구독 종류">
              {FILTERS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`r-chip ${filter === option.value ? "is-on" : ""}`}
                  aria-pressed={filter === option.value}
                  onClick={() => setFilter(option.value)}
                >
                  {option.label} ({counts[option.value]})
                </button>
              ))}
            </div>
            <SubscribedList filter={filter} />
          </>
        ) : (
          <IncomingList />
        )}
      </div>
    </main>
  );
}
