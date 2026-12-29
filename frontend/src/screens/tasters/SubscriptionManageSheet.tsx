import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import { useNotificationDialog } from "../../components/NotificationDialog";
import RetryNote from "../../components/RetryNote";
import Sheet from "../../components/Sheet";
import TasterAvatar from "../../components/TasterAvatar";
import type { ActiveSubscription } from "../../models/community";
import type { Taster } from "../../models/place";
import { formatDotDate } from "../../utils/format";
import {
  askEndSubscription,
  confirmResumeSubscription,
  confirmUpgradeToPaid,
  daysLeft,
  isEndReserved,
  planLabel,
} from "./tasterData";

/**
 * 구독 한 건의 관리 시트. 내가 구독한 맛객 줄(SubscribedList)과 맛객 프로필의 "구독 중"(ProfileActionBar)이 같이 씁니다.
 * - 무료: "유료 구독으로 바꾸기"(무료 자리가 비어 다른 맛객을 무료로 구독할 수 있음) · 구독 해지(바로 끝남)
 * - 유료: 남은 기간과 다음 자동 연장일(해지 예약이면 이용 종료일) · 구독 해지(해지 예약) 또는 해지 예약 취소
 * 유료 구독은 같은 개월 수로 자동 연장되므로 미리 기간을 늘리는 버튼은 두지 않습니다. 프로필에서 열면 "프로필 보기"는 뺍니다.
 */
export default function SubscriptionManageSheet({
  subscription,
  taster,
  onClose,
  hasProfileLink = true,
}: {
  subscription: ActiveSubscription;
  taster: Taster;
  onClose: () => void;
  hasProfileLink?: boolean;
}) {
  const app = useAppData();
  const dialog = useNotificationDialog();
  const { confirm } = dialog;
  const [isBusy, setIsBusy] = useState(false);
  const remainingDays = daysLeft(subscription.endAt);
  const isPaid = subscription.subscriptionType === "PAID";
  const isReserved = isEndReserved(subscription);

  async function end() {
    const choice = await askEndSubscription(dialog, taster.tasterName, subscription, {
      free: app.freeSubscription,
      freeAfterEnd: app.freeAfterEndSubscription,
    });
    if (choice) await whileBusy(() => app.actions.endSubscription(subscription, choice.freeAfterEnd));
  }

  async function resume() {
    if (await confirmResumeSubscription(confirm, taster.tasterName)) {
      await whileBusy(() => app.actions.resumeSubscription(subscription));
    }
  }

  /** 판매 중인 가장 짧은 기간으로 바꿉니다(상품을 못 받았으면 버튼이 막혀 있음). */
  async function upgrade() {
    const plan = app.subscriptionPlans[0];
    if (!plan) return;
    if (await confirmUpgradeToPaid(confirm, taster.tasterName, plan.termMonths)) {
      await whileBusy(() => app.actions.upgradeToPaid(subscription, plan.termMonths));
    }
  }

  /** 저장됐을 때만 시트를 닫습니다. 실패는 동작 함수(useCommunity)가 알리고, 시트는 남겨 다시 누를 수 있게 합니다. */
  async function whileBusy(action: () => Promise<boolean>) {
    setIsBusy(true);
    try {
      if (await action()) onClose();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Sheet title="구독 관리" onClose={onClose} className="r-tasters-manage-sheet">
      <div className="r-tasters-manage-sheet__head">
        <TasterAvatar taster={taster} className="r-tasters-avatar r-tasters-avatar--md" />
        <span>
          <b>{taster.tasterName}</b>
          <small>{planLabel(subscription)}</small>
        </span>
      </div>
      {isPaid && (
        <div className="r-tasters-manage-sheet__term">
          <span>남은 기간</span>
          <b>{remainingDays !== null ? `${remainingDays}일` : "확인할 수 없음"}</b>
          <small>
            {formatDotDate(subscription.startAt)} 시작
            {subscription.endAt &&
              (isReserved
                ? ` · ${formatDotDate(subscription.endAt)} 이용 종료(해지 예약)${subscription.freeAfterEnd ? " · 그 뒤 무료 구독" : ""}`
                : ` · ${formatDotDate(subscription.endAt)} 자동 연장`)}
          </small>
          {subscription.priceAmount === 0 && <small>정식 결제 전이라 지금은 무료로 이용해요.</small>}
        </div>
      )}
      <div className="r-tasters-manage-sheet__actions">
        {/* 유료 상품을 못 받아 "유료 구독으로 바꾸기"가 막혔으면 이유를 알리고 다시 받게 합니다. */}
        {!isPaid && app.subscriptionPlansState === "error" && (
          <RetryNote message="유료 구독 상품을 불러오지 못했어요." onRetry={app.actions.reloadPublicInfo} />
        )}
        {!isPaid && (
          <button
            type="button"
            className="r-button r-button--primary r-button--block"
            disabled={isBusy || !app.subscriptionPlans.length}
            onClick={() => void upgrade()}
          >
            유료 구독으로 바꾸기
          </button>
        )}
        {hasProfileLink && (
          <button
            type="button"
            className="r-button r-button--secondary r-button--block"
            onClick={() => go("profile", taster.tasterId)}
          >
            프로필 보기
          </button>
        )}
        {isReserved ? (
          <button
            type="button"
            className="r-button r-button--primary r-button--block"
            disabled={isBusy}
            onClick={() => void resume()}
          >
            {isBusy ? "처리하는 중…" : "해지 예약 취소"}
          </button>
        ) : (
          <button
            type="button"
            className="r-button r-button--soft r-button--block"
            disabled={isBusy}
            onClick={() => void end()}
          >
            {isBusy ? "처리하는 중…" : isPaid ? "해지 예약" : "구독 해지"}
          </button>
        )}
      </div>
    </Sheet>
  );
}
