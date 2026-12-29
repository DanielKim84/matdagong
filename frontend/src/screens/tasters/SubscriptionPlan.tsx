import type { ReactNode } from "react";
import Icon from "../../components/Icon";
import type { ActiveSubscription } from "../../models/community";
import { formatDotDate } from "../../utils/format";
import { isEndReserved } from "./tasterData";

/**
 * 지금 구독 중인 구독의 상태 한 줄: "유료 구독"(코랄) · "무료 구독"(회색) 알약, 해지 예약이면 "해지 예약" 알약, 유료면 "다음 연장/만료 날짜".
 * 내가 구독한 맛객 목록(SubscribedList)과 맛객 프로필 이름 아래(TasterProfileScreen), 나를 구독한 사람 목록(IncomingList)이
 * 같은 모양·색을 씁니다(2026-12-07: 프로필만 무료를 코랄 글자로 그려 목록과 색 뜻이 반대였음). 늘 지금 구독 중인 것만 받으므로
 * "활성"은 붙이지 않습니다. 종료일(endAt)이 없는 구독(나를 구독한 사람)은 날짜 대신 children(예: "N부터 구독")을 둡니다.
 */
export default function SubscriptionPlan({
  subscription,
  className = "",
  children,
}: {
  subscription: Pick<ActiveSubscription, "subscriptionType" | "autoRenew"> & { endAt?: string | null };
  className?: string;
  children?: ReactNode;
}) {
  const isFree = subscription.subscriptionType === "FREE";
  return (
    <span className={`r-tasters-row__plan ${className}`}>
      <em className={isFree ? "is-free" : "is-paid"}>{isFree ? "무료 구독" : "유료 구독"}</em>
      {isEndReserved(subscription) && (
        <em className="is-ending">
          <Icon name="clock" />
          해지 예약
        </em>
      )}
      {!isFree && subscription.endAt && (
        <small>
          {subscription.autoRenew ? "자동 연장" : "이용 종료"} {formatDotDate(subscription.endAt)}
        </small>
      )}
      {children}
    </span>
  );
}
