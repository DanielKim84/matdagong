import { useCallback, useEffect, useState } from "react";
import {
  cancelSubscription,
  createSubscription,
  createTagRequest,
  getIncomingSubscriptions,
  getMyReportedTasters,
  getMyTagRequests,
  getSubscriptions,
  getTasteTags,
  getTasters,
  reportTaster,
  updateSubscriptionRenewal,
} from "../services/community";
import { ApiError } from "../services/http";
import { ensureMyProfile, saveMyProfile } from "../services/profile";
import {
  PRELAUNCH_PAID_TERM_MONTHS,
  type ActiveSubscription,
  type IncomingSubscription,
  type MyProfile,
  type ProfileChanges,
  type TagRequestInput,
  type TasteTag,
  type TasterReportReason,
} from "../models/community";
import type { Taster } from "../models/place";
import { errorMessage } from "../utils/errorMessage";
import { formatMonthDay } from "../utils/format";
import { RETRY_LATER_MESSAGE, type AppNotice } from "./AppData";

/**
 * 커뮤니티 상태(내 프로필, 맛객, 취향 태그, 구독, 내가 신고한 맛객)와 그 동작입니다.
 * 처음 그릴 때 한 번 불러오고, 프로필 저장·구독 해지(예약) 뒤 다시 맞춥니다.
 */
export function useCommunity(accessToken: string, displayName: string, notify: (notice: AppNotice) => void) {
  const [communityTasters, setCommunityTasters] = useState<Taster[]>([]);
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [tasteTags, setTasteTags] = useState<TasteTag[]>([]);
  const [subscriptions, setSubscriptions] = useState<ActiveSubscription[]>([]);
  const [incomingSubscriptions, setIncomingSubscriptions] = useState<IncomingSubscription[]>([]);
  const [reportedTasterIds, setReportedTasterIds] = useState<string[]>([]);

  const refreshCommunity = useCallback(async () => {
    const profile = await ensureMyProfile(accessToken, displayName);
    setMyProfile(profile);
    // 맛객 목록만 꼭 있어야 하고, 나머지(구독·태그·신고 내역)는 하나가 실패해도 받은 것은 반영합니다.
    const results = await Promise.allSettled([
      getTasters(accessToken),
      getSubscriptions(accessToken),
      getTasteTags(accessToken),
      getIncomingSubscriptions(accessToken),
      getMyReportedTasters(accessToken),
    ]);
    const [tastersResult, subscriptionsResult, tasteTagsResult, incomingResult, reportedResult] = results;
    if (tastersResult.status === "rejected") throw tastersResult.reason;
    setCommunityTasters(tastersResult.value);
    setSubscriptions(subscriptionsResult.status === "fulfilled" ? subscriptionsResult.value : []);
    setTasteTags(tasteTagsResult.status === "fulfilled" ? tasteTagsResult.value : []);
    setIncomingSubscriptions(incomingResult.status === "fulfilled" ? incomingResult.value : []);
    setReportedTasterIds(reportedResult.status === "fulfilled" ? reportedResult.value : []);
    const unavailable = results.find((result) => result.status === "rejected");
    if (unavailable?.status === "rejected") {
      notify({
        kind: "error",
        title: "일부 정보를 불러오지 못했어요",
        message: errorMessage(unavailable.reason, RETRY_LATER_MESSAGE),
      });
    }
  }, [accessToken, displayName, notify]);

  useEffect(() => {
    refreshCommunity().catch((cause: unknown) =>
      notify({
        kind: "error",
        title: "서비스 정보를 불러오지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      }),
    );
  }, [refreshCommunity, notify]);

  /** 맛객 목록(신뢰 %)만 다시 받습니다. 실패해도 다음 새로고침에 맞춰집니다. */
  const reloadTasters = useCallback(() => {
    getTasters(accessToken)
      .then(setCommunityTasters)
      .catch(() => {});
  }, [accessToken]);

  const requestTag = useCallback((input: TagRequestInput) => createTagRequest(accessToken, input), [accessToken]);
  const loadTagRequests = useCallback(() => getMyTagRequests(accessToken), [accessToken]);

  /**
   * 맛객 프로필과 구독 관리 시트의 해지가 같은 안내와 새로고침을 쓰도록 한곳에서 처리합니다(묻는 창은 tasterData의
   * askEndSubscription). 무료 구독은 바로 끝내고, 유료 구독은 해지 예약(종료일까지 이용, freeAfterEnd면 끝나고 무료로 이어 감)합니다.
   */
  async function endSubscription(subscription: ActiveSubscription, freeAfterEnd: boolean) {
    const isPaid = subscription.subscriptionType === "PAID" && !!subscription.endAt;
    try {
      if (isPaid) await updateSubscriptionRenewal(accessToken, subscription.subscriptionId, false, freeAfterEnd);
      else await cancelSubscription(accessToken, subscription.subscriptionId);
      setSubscriptions(await getSubscriptions(accessToken));
      notify(
        isPaid
          ? {
              kind: "success",
              title: "해지를 예약했어요",
              message: `${formatMonthDay(subscription.endAt)}까지 이용할 수 있어요.${freeAfterEnd ? " 그 뒤에는 무료 구독으로 이어 가요." : ""}`,
            }
          : { kind: "success", title: "구독을 해지했어요", message: "언제든 다시 구독할 수 있어요." },
      );
    } catch (cause) {
      notify({ kind: "error", title: "구독을 해지하지 못했어요", message: errorMessage(cause, RETRY_LATER_MESSAGE) });
    }
  }

  /** 무료로 구독 중인 맛객을 유료로 바꿉니다(서버가 같은 구독을 유료로 바꿈, 무료 자리가 빔). 정식 결제 전이라 0원입니다. */
  async function upgradeToPaid(subscription: ActiveSubscription) {
    try {
      await createSubscription(accessToken, subscription.targetAccountId, "PAID", PRELAUNCH_PAID_TERM_MONTHS);
      setSubscriptions(await getSubscriptions(accessToken));
      notify({
        kind: "success",
        title: "유료 구독으로 바꿨어요",
        message: "정식 결제 전까지는 무료예요. 무료 자리가 비어 다른 맛객 한 명을 무료로 구독할 수 있어요.",
      });
    } catch (cause) {
      notify({
        kind: "error",
        title: "유료 구독으로 바꾸지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
    }
  }

  /** 유료 구독의 해지 예약을 취소해 자동 연장을 다시 켭니다(끝나고 무료로 이어 가기도 함께 풀림). */
  async function resumeSubscription(subscription: ActiveSubscription) {
    try {
      await updateSubscriptionRenewal(accessToken, subscription.subscriptionId, true, false);
      setSubscriptions(await getSubscriptions(accessToken));
      notify({
        kind: "success",
        title: "해지 예약을 취소했어요",
        message: `${formatMonthDay(subscription.endAt)}부터 같은 기간으로 자동 연장돼요.`,
      });
    } catch (cause) {
      notify({
        kind: "error",
        title: "해지 예약을 취소하지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
    }
  }

  /**
   * 맛객을 신고하고, 신고 버튼이 다시 눌리지 않게 신고한 맛객 목록에 넣습니다.
   * 이미 신고해 둔 맛객(409)이어도 목록에 넣은 뒤 오류를 그대로 던져 화면이 안내하게 합니다.
   */
  async function reportTasterById(tasterId: string, reason: TasterReportReason, memo: string, placeId?: string) {
    const markReported = () => setReportedTasterIds((ids) => (ids.includes(tasterId) ? ids : [...ids, tasterId]));
    try {
      await reportTaster(accessToken, tasterId, reason, memo, placeId);
      markReported();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) markReported();
      throw cause;
    }
  }

  async function saveProfile(changes: ProfileChanges) {
    // 저장된 프로필은 화면 상태에 바로 반영하고 저장 완료를 알립니다. 취향이 바뀌면 달라지는 맛객 목록(취향 %)·구독 정보는
    // 원격 DB라 다시 받는 데 시간이 걸려, 기다리지 않고 뒤에서 받습니다(못 받아도 다음에 화면을 열 때 다시 받음).
    setMyProfile(await saveMyProfile(accessToken, changes));
    notify({ kind: "success", title: "변경 내용을 저장했어요", message: "프로필과 취향 태그에 반영했어요." });
    refreshCommunity().catch(() => undefined);
  }

  return {
    communityTasters,
    myProfile,
    tasteTags,
    subscriptions,
    incomingSubscriptions,
    reportedTasterIds,
    refreshCommunity,
    reloadTasters,
    requestTag,
    loadTagRequests,
    endSubscription,
    resumeSubscription,
    upgradeToPaid,
    reportTaster: reportTasterById,
    saveProfile,
  };
}
