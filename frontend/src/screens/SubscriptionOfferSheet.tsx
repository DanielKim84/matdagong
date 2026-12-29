import { useState } from "react";
import { useAppData } from "../app/AppData";
import Icon from "../components/Icon";
import RetryNote from "../components/RetryNote";
import { useNotificationDialog } from "../components/NotificationDialog";
import SubScreen from "../components/SubScreen";
import TasterAvatar from "../components/TasterAvatar";
import { ApiError } from "../services/http";
import type { SubscriptionSlot } from "../models/community";
import { formatNumber, withDirectionParticle } from "../utils/format";
import { errorMessage } from "../utils/errorMessage";
import { reservedFreeAfterEnd, reservedFreeAfterEndEnds } from "./tasters/tasterData";

/**
 * 구독 선택(보드 16-03, 전체 화면): 보드와 같은 사진(오른쪽 인물 · 왼쪽 나무 배경 위 "좋아하는 맛객을 구독하고 더 가까이 만나세요.",
 * 글이 사진에 들어 있어 화면 읽기용 글만 따로 둠), 큰 아이콘과 글의 무료 구독 · 유료 구독 설명 줄, 아래 "무료로 구독하기"와
 * "유료로 구독하기 · 지금은 무료"입니다. 구독할 맛객은 useAppData().subscriptionTarget이고, 사진 바로 아래에 그 맛객의 얼굴 · 이름 ·
 * "이 맛객을 구독해요"를 둡니다(보드에 없는 줄, 2026-12-28: 보드 적용 전 "○○ 구독하기" 머리글을 되살림 — 누구를 구독하는지 화면에 없었음).
 * - 무료: 버튼은 언제나 "무료로 구독하기"이고, 무료 구독은 한 명만이라 이미 다른 맛객을 무료로 구독 중이면 누르는 순간 확인 창으로
 *   "○○ 맛객의 무료 구독을 풀고 △△ 맛객을 무료로 구독할까요?"를 묻습니다(설명 줄·버튼 글은 바꾸지 않음).
 * - 유료: 판매 중인 상품(관리자 "운영 설정", useAppData().subscriptionPlans)의 기간으로 자동 연장합니다. 상품이 하나면 고르는 칸 없이
 *   그 기간으로, 둘 이상이면 유료 구독 설명 아래 "N개월 · 가격" 칩에서 고릅니다(보드에 없는 칩, 2026-12-17 구독 상품 표). 정식 결제
 *   전이라 가격과 상관없이 지금은 받지 않습니다(docs/subscription-payment.md). 무료는 한 명뿐이라 여러 맛객을 구독할 수 있게 열어
 *   둡니다(보드 16-03 "유료로 구독하기 · 지금은 무료"). 상품을 못 받았으면 유료 버튼을 막고 버튼 위에 이유와 "다시 불러오기"를
 *   둡니다(RetryNote). 자동 연장되는 구독이라 누르면
 *   확인 창으로 누구를 · 몇 개월마다 · 지금은 돈이 나가지 않음을 알리고 한 번 묻습니다(2026-12-28: 보드 적용 전 확인 창을 되살림).
 */
export default function SubscriptionOfferSheet() {
  const {
    subscriptionTarget,
    freeSubscription,
    freeAfterEndSubscription,
    subscriptionPlans,
    subscriptionPlansState,
    actions,
  } = useAppData();
  const { confirm } = useNotificationDialog();
  const [submitting, setSubmitting] = useState<"FREE" | "PAID" | null>(null);
  const [error, setError] = useState("");
  const [pickedTerm, setPickedTerm] = useState<number | null>(null);
  const plan = subscriptionPlans.find((item) => item.termMonths === pickedTerm) ?? subscriptionPlans[0];

  if (!subscriptionTarget) return null;
  const taster = subscriptionTarget;
  const isOtherFree = (slot: SubscriptionSlot | null | undefined): slot is SubscriptionSlot =>
    !!slot && slot.targetAccountId !== taster.tasterId;

  /** 다른 맛객의 무료 구독을 풀고 이 맛객으로 바꿀지 묻습니다. */
  function confirmReplacement(currentFree: SubscriptionSlot) {
    const freeName = currentFree.targetNickname;
    const reserved = reservedFreeAfterEnd(freeAfterEndSubscription);
    return confirm({
      title: "무료 구독은 한 명만 할 수 있어요",
      message: [
        `지금 ${freeName}님을 무료로 구독 중이에요. ${freeName}님의 무료 구독을 풀고 ${taster.tasterName}님을 무료로 구독할까요?`,
        reserved
          ? `${reserved.targetNickname}님 유료 구독이 끝나면 무료로 이어 가기로 한 것도 풀려서 ${reservedFreeAfterEndEnds(reserved)}`
          : "",
        "둘 다 구독하려면 유료 구독(지금은 무료)을 골라 주세요.",
      ]
        .filter(Boolean)
        .join(" "),
      tone: "warning",
      icon: "people",
      confirmLabel: "바꿔서 구독하기",
    });
  }

  /**
   * 무료 자리가 비어 있어도, 다른 유료 구독(A)에 "끝나면 무료로 이어 가기"를 걸어 뒀으면 먼저 묻습니다. 이 맛객을 무료로 구독하면
   * A의 예약이 풀리므로 두 이름으로 무엇이 바뀌는지 말합니다(2026-12-14 사용자 결정).
   */
  function confirmReleaseFreeAfterEnd(reserved: SubscriptionSlot) {
    return confirm({
      title: "무료로 구독할 맛객을 바꿀까요?",
      message: `지금은 ${reserved.targetNickname}님 유료 구독이 끝나면 무료로 이어 가기로 해 뒀어요. 무료는 한 명만이라 ${taster.tasterName}님을 지금 무료로 구독하면 ${reservedFreeAfterEndEnds(reserved)}`,
      tone: "warning",
      icon: "people",
      confirmLabel: `${withDirectionParticle(taster.tasterName)} 바꾸기`,
    });
  }

  /** 유료 구독은 자동 연장이라 시작 전에 누구를 · 몇 개월마다인지 한 번 묻습니다. */
  function confirmPaid() {
    return confirm({
      title: "유료로 구독할까요?",
      message: `${taster.tasterName}님을 ${plan?.termMonths ?? 1}개월마다 자동으로 이어지는 유료 구독으로 구독해요. 정식 결제 전까지는 돈이 나가지 않아요.`,
      tone: "info",
      icon: "crown",
      confirmLabel: "구독하기",
    });
  }

  async function subscribe(type: "FREE" | "PAID") {
    if (type === "PAID" && !(await confirmPaid())) return;
    const needsReplacement = type === "FREE" && isOtherFree(freeSubscription);
    if (needsReplacement && !(await confirmReplacement(freeSubscription))) return;
    const reserved = type === "FREE" && !needsReplacement ? reservedFreeAfterEnd(freeAfterEndSubscription) : undefined;
    if (reserved && !(await confirmReleaseFreeAfterEnd(reserved))) return;
    await submit(type, needsReplacement);
  }

  async function submit(type: "FREE" | "PAID", isReplacementConfirmed: boolean) {
    setSubmitting(type);
    setError("");
    try {
      // 그 맛객의 구독을 ID 묶음에 반영한 뒤 돌아오므로, 시트가 닫힌 뒤 같은 맛객을 바로 또 구독하지 않습니다(useCommunity.subscribe).
      const result = await actions.subscribe(
        taster.tasterId,
        type,
        isReplacementConfirmed,
        type === "PAID" ? (plan?.termMonths ?? null) : null,
      );
      actions.closeSubscription();
      actions.notify(
        type === "PAID"
          ? {
              kind: "success",
              title: "유료 구독을 시작했어요",
              message: `정식 결제 전까지는 무료예요. ${plan?.termMonths ?? 1}개월마다 자동 연장돼요.`,
            }
          : {
              kind: "success",
              title: "무료 구독을 시작했어요",
              message: result.replacedFreeNickname
                ? `${result.replacedFreeNickname} 무료 구독이 종료되고 ${taster.tasterName} 구독으로 바뀌었어요.`
                : `${taster.tasterName}의 맛집 소식을 받아볼 수 있어요.`,
            },
      );
    } catch (cause) {
      setSubmitting(null);
      // 화면의 구독 ID 묶음이 늦어 다른 맛객의 무료 구독을 몰랐으면 서버가 409("기존 무료 구독 변경을 확인해 주세요")로 막습니다.
      // 409는 "이미 구독 중"도 같아 상태 코드만으로 나누지 않고, 이 맛객의 구독과 무료 자리를 다시 물어 다른 무료 구독이 있으면 교체 확인을 다시 띄웁니다.
      if (type === "FREE" && !isReplacementConfirmed && cause instanceof ApiError && cause.status === 409) {
        const latestFree = (await actions.refreshSubscriptionOf(taster.tasterId).catch(() => null))?.free;
        if (isOtherFree(latestFree)) {
          if (await confirmReplacement(latestFree)) await submit("FREE", true);
          return;
        }
      }
      setError(errorMessage(cause, "구독을 완료하지 못했어요."));
    }
  }

  return (
    <SubScreen
      title="구독 선택"
      onClose={actions.closeSubscription}
      className="r-tasters-offer"
      footer={
        <div className="r-tasters-offer__buttons">
          {/* 실패 글은 본문 끝에 두면 작은 화면에서 아래 고정 버튼 줄에 가려 보이지 않아, 버튼 바로 위에 둡니다. */}
          {error && (
            <p className="r-error-text" role="alert">
              {error}
            </p>
          )}
          {subscriptionPlansState === "error" && (
            <RetryNote
              message="유료 구독 상품을 불러오지 못해 지금은 무료 구독만 할 수 있어요."
              onRetry={actions.reloadPublicInfo}
            />
          )}
          <button
            type="button"
            className="r-button r-button--primary r-button--block"
            disabled={submitting !== null}
            onClick={() => void subscribe("FREE")}
          >
            {submitting === "FREE" ? "구독하는 중…" : "무료로 구독하기"}
          </button>
          <button
            type="button"
            className="r-button r-button--secondary r-button--block"
            disabled={submitting !== null || !plan}
            onClick={() => void subscribe("PAID")}
          >
            {submitting === "PAID" ? "구독하는 중…" : "유료로 구독하기 · 지금은 무료"}
          </button>
        </div>
      }
    >
      {/* 보드 16-03에서 잘라 낸 사진(public/assets/content/subscription-offer.jpg)에 큰 글이 들어 있습니다. */}
      <div className="r-tasters-offer__cover">
        <img src="/assets/content/subscription-offer.jpg" alt="" />
        <p className="visually-hidden">좋아하는 {taster.tasterName}님을 구독하고 더 가까이 만나세요.</p>
      </div>

      <div className="r-tasters-offer__who">
        <TasterAvatar className="r-tasters-avatar r-tasters-avatar--md" taster={taster} />
        <span>
          <b>{taster.tasterName}</b>
          <small>이 맛객을 구독해요</small>
        </span>
      </div>

      <ul className="r-tasters-offer__plans">
        <li>
          <span className="r-tasters-offer__icon">
            <Icon name="heart" />
          </span>
          <span>
            <b>무료 구독</b>
            <small>맛객의 공개된 콘텐츠를 계속 받아볼 수 있어요.</small>
          </span>
        </li>
        <li>
          <span className="r-tasters-offer__icon">
            <Icon name="crown" />
          </span>
          <span>
            <b>유료 구독</b>
            <small>
              무료 구독과 따로, 원하는 맛객을 모두 구독할 수 있어요.
              <br />
              정식 결제 전까지는 무료예요!
            </small>
            {subscriptionPlans.length > 1 && (
              <span className="r-chips r-chips--wrap r-tasters-offer__terms" role="group" aria-label="유료 구독 기간">
                {subscriptionPlans.map((item) => {
                  const isOn = item.termMonths === plan?.termMonths;
                  return (
                    <button
                      key={item.termMonths}
                      type="button"
                      className={`r-chip ${isOn ? "is-on" : ""}`}
                      aria-pressed={isOn}
                      onClick={() => setPickedTerm(item.termMonths)}
                    >
                      {item.termMonths}개월 · {formatNumber(item.priceAmt)}원
                    </button>
                  );
                })}
              </span>
            )}
          </span>
        </li>
      </ul>
    </SubScreen>
  );
}
