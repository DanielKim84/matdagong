import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import ListMore from "../../components/ListMore";
import { EmptyState } from "../../components/ui";
import { HIDDEN_TASTER_NAME, incomingTotalOf } from "../../models/community";
import { formatDotDate } from "../../utils/format";
import SubscriptionPlan from "./SubscriptionPlan";
import TasterCard from "./TasterCard";
import { cardStatsOf } from "./tasterData";

/**
 * 나를 구독한 사람(보드 16-02): 연한 코랄 "유료 구독자 N명" · 회색 "무료 구독자 N명" 상자, "총 구독자 N명",
 * 공통 사람 카드(TasterCard: 닉네임 · 점수 / 구독자·기록 / 활동 지역)에 마지막 줄로 "유료 구독/무료 구독" 알약(해지 예약한 유료면
 * 회색 시계 "해지 예약"도)과 "N부터 구독"을 둡니다. 유료 구독은 수익과 바로 이어지므로 위에 모읍니다.
 * 이름·사진·구독자·기록 수는 보이는 구독자만 서버에 물어 받아 둔 맛객 프로필(app/useTasterProfiles)로 채우고, 프로필을 받은 사람만
 * 눌러서 프로필로 갑니다. 구독자가 없어도 두 상자(0명)와 "총 구독자 0명"은 그대로 두고, 그 아래에만
 * 빈 목록 안내를 둡니다(보드 16-02 모양이 늘 보이게). 서버가 유료 구독자부터 20명씩 나눠 주므로(SubscriptionService.subscribers)
 * 목록 끝(ListMore)에 닿으면 다음 묶음을 받아 붙이고, 위 수는 받은 만큼이 아니라 서버가 센 전체 수입니다.
 */
export default function IncomingList() {
  const app = useAppData();
  const { items: subscriptions, nextCursor, paidCount, freeCount } = app.incomingSubscriptions;
  const total = incomingTotalOf(app.incomingSubscriptions);

  return (
    <>
      <section className="r-tasters-incoming-summary" aria-label="구독자 요약">
        <div className="r-tasters-incoming-summary__paid">
          <small>유료 구독자</small>
          <b>
            {paidCount}
            <small>명</small>
          </b>
        </div>
        <div className="r-tasters-incoming-summary__free">
          <small>무료 구독자</small>
          <b>
            {freeCount}
            <small>명</small>
          </b>
        </div>
      </section>
      <h2 className="r-tasters-incoming-total">총 구독자 {total}명</h2>
      {!subscriptions.length && !nextCursor && (
        <EmptyState
          icon="user-plus"
          title="아직 나를 구독한 사람이 없어요"
          message="공개 기록을 꾸준히 남기면 취향이 맞는 사람이 찾아와요."
          action={{ label: "기록 남기기", onClick: () => go("register") }}
        />
      )}

      <ul className="r-tasters-list">
        {subscriptions.map((subscription) => {
          const known = app.tasterById.get(subscription.subscriberAccountId);
          return (
            <li key={subscription.subscriptionId}>
              <TasterCard
                taster={
                  known ?? {
                    tasterId: subscription.subscriberAccountId,
                    tasterName: subscription.subscriberNickname ?? HIDDEN_TASTER_NAME,
                    avatar: subscription.avatar ?? "",
                    avatarVariant: subscription.avatarVariant,
                    note: "",
                  }
                }
                stats={cardStatsOf(known)}
                footer={
                  <SubscriptionPlan subscription={subscription}>
                    {/* 무료·유료 모두 같은 "N부터 구독"(며칠째인지는 날짜로 알 수 있고, 다음 연장일은 구독한 사람이 볼 정보라 뺌, 2026-12-03) */}
                    <small>{formatDotDate(subscription.subscribedAt)}부터 구독</small>
                  </SubscriptionPlan>
                }
                // 맛객 프로필이 있는 사람만 눌러서 프로필로 갑니다.
                onClick={known ? () => go("profile", known.tasterId) : undefined}
                label={known ? `${known.tasterName} 프로필 보기` : undefined}
              />
            </li>
          );
        })}
      </ul>
      <ListMore
        hasMore={!!nextCursor}
        onMore={() => void app.actions.loadMoreIncomingSubscriptions()}
        itemCount={subscriptions.length}
        isLoading={app.isIncomingLoadingMore}
        isFailed={app.isIncomingMoreFailed}
      />
    </>
  );
}
