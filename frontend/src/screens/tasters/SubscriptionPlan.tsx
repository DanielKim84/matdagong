import Icon from "../../components/Icon";
import type { ActiveSubscription } from "../../models/community";
import { formatDotDate } from "../../utils/format";

/**
 * 지금 구독 중인 구독의 상태 한 줄: "유료 구독"(코랄) · "무료 구독"(회색) 알약, 해지 예약이면 "해지 예약" 알약, 유료면 "다음 연장/만료 날짜".
 * 내가 구독한 맛객 목록(SubscribedList)과 맛객 프로필 이름 아래(TasterProfileScreen)가 같은 모양·색을 씁니다(2026-12-07: 프로필만
 * 무료를 코랄 글자로 그려 목록과 색 뜻이 반대였음). 늘 지금 구독 중인 것만 받으므로 "활성"은 붙이지 않습니다.
 */
export default function SubscriptionPlan({
  subscription,
  className = "",
}: {
  subscription: Pick<ActiveSubscription, "subscriptionType" | "autoRenew" | "endAt">;
  className?: string;
}) {
  const isFree = subscription.subscriptionType === "FREE";
  return (
    <span className={`r-tasters-row__plan ${className}`}>
      <em className={isFree ? "is-free" : "is-paid"}>{isFree ? "무료 구독" : "유료 구독"}</em>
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
  );
}
