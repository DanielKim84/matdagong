import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { useGuest } from "../../app/guestAccess";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import type { ActiveSubscription } from "../../models/community";
import type { Taster } from "../../models/place";
import SubscriptionManageSheet from "./SubscriptionManageSheet";

/**
 * 맛객 프로필 소개 아래의 큰 버튼(보드 08-03): 내 프로필은 편집, 다른 맛객은 구독하기 또는 구독 중입니다.
 * 구독 중을 누르면 내가 구독한 맛객과 같은 구독 관리 시트(유료로 바꾸기 · 해지 · 해지 예약 취소)를 엽니다. 구독 중인지와 그 구독은
 * 프로필 화면이 그 맛객 한 건만 물어 넘겨 줍니다(useTasterSubscription). 구독은 받는 중이거나 못 받았으면 null이라, 그때 누르면 다시
 * 묻습니다(onRetry).
 */
export default function ProfileActionBar({
  taster,
  isOwn,
  isSubscribed,
  subscription,
  onRetry,
}: {
  taster: Taster;
  isOwn: boolean;
  isSubscribed: boolean;
  subscription: ActiveSubscription | null;
  onRetry: () => void;
}) {
  const app = useAppData();
  const guest = useGuest();
  const [isManaging, setIsManaging] = useState(false);

  if (isOwn) {
    return (
      <button
        type="button"
        className="r-button r-button--secondary r-button--block r-tasters-subscribe"
        onClick={() => go("profile-edit")}
      >
        <Icon name="pencil" /> 프로필 편집
      </button>
    );
  }
  return isSubscribed ? (
    <>
      <button
        type="button"
        className="r-button r-button--secondary r-button--block r-tasters-subscribe is-subscribed"
        onClick={() => (subscription ? setIsManaging(true) : onRetry())}
        aria-label={`${taster.tasterName} 구독 중, 눌러서 구독 관리`}
      >
        <Icon name="check" /> 구독 중
      </button>
      {isManaging && subscription && (
        <SubscriptionManageSheet
          subscription={subscription}
          taster={taster}
          hasProfileLink={false}
          onClose={() => setIsManaging(false)}
        />
      )}
    </>
  ) : (
    <button
      type="button"
      className="r-button r-button--primary r-button--block r-tasters-subscribe"
      onClick={() => app.actions.openSubscription(taster.tasterId)}
    >
      <Icon name="user-plus" />
      {/* 로그인 없이 보기는 무료 구독 여부를 몰라 시안처럼 "구독하기"만 씁니다(누르면 가입 안내 시트, app/GuestApp). */}
      {guest || app.freeSubscription ? "구독하기" : "구독하기 · 무료로 시작"}
    </button>
  );
}
