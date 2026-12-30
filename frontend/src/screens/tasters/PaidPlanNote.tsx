import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import RetryNote from "../../components/RetryNote";

/**
 * 유료 구독 버튼이 왜 막혔는지 그 버튼 위에 알리는 한 줄입니다. 구독 선택(SubscriptionOfferSheet "유료로 구독하기")과
 * 구독 관리 시트(SubscriptionManageSheet "유료 구독으로 바꾸기")가 같은 문구로 함께 씁니다. 버튼은 고를 상품이 없으면 막히는데
 * (useAppData().subscriptionPlans가 빔), 그 이유가 둘이라 갈라 알립니다(app/usePublicInfo의 plansState).
 * - 상품을 못 받음: "구독 상품을 불러오지 못했어요" + "다시 불러오기"(RetryNote)
 * - 받았는데 판매 중인 상품이 없음(관리자 "운영 설정"에서 모두 내림): "지금은 유료 구독을 받지 않아요"
 * 받는 중이거나 상품이 있으면 아무것도 그리지 않습니다.
 */
export default function PaidPlanNote() {
  const { subscriptionPlans, subscriptionPlansState, actions } = useAppData();
  if (subscriptionPlansState === "error") {
    return <RetryNote message="구독 상품을 불러오지 못했어요." onRetry={actions.reloadPublicInfo} />;
  }
  if (subscriptionPlansState === "ready" && !subscriptionPlans.length) {
    return (
      <p className="r-info-note" role="status">
        <Icon name="info" />
        지금은 유료 구독을 받지 않아요.
      </p>
    );
  }
  return null;
}
