import { useCallback, useEffect, useRef, useState } from "react";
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
  type TagRequest,
  type TagRequestInput,
  type TasteTag,
  type TasterReportReason,
} from "../models/community";
import type { Taster } from "../models/place";
import { errorMessage } from "../utils/errorMessage";
import { formatDotDate } from "../utils/format";
import { RETRY_LATER_MESSAGE, type AppNotice, type CommunityStatus } from "./AppData";

/**
 * 커뮤니티 상태(내 프로필, 맛객, 취향 태그, 구독, 내가 신고한 맛객)와 그 동작입니다.
 * 처음 그릴 때 한 번 불러오고, 프로필 저장·구독 바꾸기 뒤 다시 맞춥니다.
 */
export function useCommunity(accessToken: string, displayName: string, notify: (notice: AppNotice) => void) {
  const [communityTasters, setCommunityTasters] = useState<Taster[]>([]);
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [tasteTags, setTasteTags] = useState<TasteTag[]>([]);
  const [subscriptions, setSubscriptions] = useState<ActiveSubscription[]>([]);
  const [incomingSubscriptions, setIncomingSubscriptions] = useState<IncomingSubscription[]>([]);
  const [reportedTasterIds, setReportedTasterIds] = useState<string[]>([]);
  const [communityStatus, setCommunityStatus] = useState<CommunityStatus>("loading");
  // 목록 새로고침의 요청 순번. 여러 새로고침이 겹치면 늦게 온 옛 응답이 새 값을 덮지 않게, 목록마다 가장 최근 요청의 응답만 반영합니다.
  // 맛객 목록(reloadTasters)과 구독 목록(reloadSubscriptions)은 따로도 다시 받으므로 순번을 나눠 둡니다.
  const requestSeq = useRef({ community: 0, tasters: 0, subscriptions: 0 });

  const refreshCommunity = useCallback(async () => {
    const seq = requestSeq.current;
    const communityNo = ++seq.community;
    const tastersNo = ++seq.tasters;
    const subscriptionsNo = ++seq.subscriptions;
    const isLatest = () => communityNo === seq.community;
    // 처음 불러오기가 실패한 뒤 "다시 불러오기"를 누르면 다시 불러오는 중으로 보입니다. 이미 받은 뒤의 새로고침은 화면을 그대로 둡니다.
    setCommunityStatus((status) => (status === "failed" ? "loading" : status));
    try {
      const profile = await ensureMyProfile(accessToken, displayName);
      if (!isLatest()) return;
      setMyProfile(profile);
      // 맛객 목록만 꼭 있어야 하고, 나머지(구독·태그·신고 내역)는 하나가 실패해도 받은 것은 반영합니다.
      // 실패한 값은 빈 목록으로 지우지 않고 전에 받은 값을 둡니다 — 구독 목록이 비면 구독 중인 맛객에 "구독하기"가 뜨고 이미 신고한 맛객을 또 신고하게 됩니다.
      const results = await Promise.allSettled([
        getTasters(accessToken),
        getSubscriptions(accessToken),
        getTasteTags(accessToken),
        getIncomingSubscriptions(accessToken),
        getMyReportedTasters(accessToken),
      ]);
      if (!isLatest()) return;
      const [tastersResult, subscriptionsResult, tasteTagsResult, incomingResult, reportedResult] = results;
      if (tastersResult.status === "rejected") throw tastersResult.reason;
      if (tastersNo === seq.tasters) setCommunityTasters(tastersResult.value);
      if (subscriptionsResult.status === "fulfilled" && subscriptionsNo === seq.subscriptions) {
        setSubscriptions(subscriptionsResult.value);
      }
      if (tasteTagsResult.status === "fulfilled") setTasteTags(tasteTagsResult.value);
      if (incomingResult.status === "fulfilled") setIncomingSubscriptions(incomingResult.value);
      if (reportedResult.status === "fulfilled") setReportedTasterIds(reportedResult.value);
      setCommunityStatus("loaded");
      const unavailable = results.find((result) => result.status === "rejected");
      if (unavailable?.status === "rejected") {
        notify({
          kind: "error",
          title: "일부 정보를 불러오지 못했어요",
          message: errorMessage(unavailable.reason, RETRY_LATER_MESSAGE),
        });
      }
    } catch (cause) {
      // 더 새 요청이 있으면 그 요청이 상태와 안내를 맡습니다.
      if (!isLatest()) return;
      // 이미 한 번 받았으면 화면은 받은 값으로 계속 쓰고, 처음 불러오기에서만 실패 화면(EmptyState 오류)을 보입니다.
      setCommunityStatus((status) => (status === "loaded" ? status : "failed"));
      throw cause;
    }
  }, [accessToken, displayName, notify]);

  /**
   * 구독을 바꾼 뒤 구독 목록과 함께 구독자 수(맛객 목록)·나를 구독한 사람도 서버 값으로 맞춥니다. 바꾸기는 이미 끝났으므로
   * 다시 받기만 실패하면 성공 안내는 그대로 두고 따로 알립니다.
   */
  const syncCommunity = useCallback(async () => {
    try {
      await refreshCommunity();
    } catch (cause) {
      notify({
        kind: "error",
        title: "최신 정보를 불러오지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
    }
  }, [refreshCommunity, notify]);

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
    const seq = requestSeq.current;
    const tastersNo = ++seq.tasters;
    getTasters(accessToken)
      .then((tasters) => {
        if (tastersNo === seq.tasters) setCommunityTasters(tasters);
      })
      .catch(() => {});
  }, [accessToken]);

  /** 구독 목록만 다시 받아 반영하고 돌려줍니다(구독 직후 시트를 닫기 전, 무료 구독 교체 확인을 다시 띄우기 전). */
  const reloadSubscriptions = useCallback(async () => {
    const seq = requestSeq.current;
    const subscriptionsNo = ++seq.subscriptions;
    const latest = await getSubscriptions(accessToken);
    if (subscriptionsNo === seq.subscriptions) setSubscriptions(latest);
    return latest;
  }, [accessToken]);

  const requestTag = useCallback((input: TagRequestInput) => createTagRequest(accessToken, input), [accessToken]);
  const loadTagRequests = useCallback(
    (requestType: TagRequest["requestType"]) => getMyTagRequests(accessToken, requestType),
    [accessToken],
  );

  /**
   * 맛객을 구독합니다(구독 선택 시트). 정식 결제 전 유료 구독은 0원이고 기간을 고르지 않습니다(PRELAUNCH_PAID_TERM_MONTHS).
   * 시트를 닫기 전에 새 구독 목록을 먼저 반영해, 닫히자마자 같은 맛객의 "구독하기"를 또 누르지 않게 합니다.
   * 구독자 수·나를 구독한 사람은 기다리지 않고 뒤에서 맞춥니다. 실패하면 오류를 던집니다.
   */
  async function subscribe(targetAccountId: string, type: "FREE" | "PAID", isFreeReplacementConfirmed: boolean) {
    const result =
      type === "FREE"
        ? await createSubscription(accessToken, targetAccountId, "FREE", null, isFreeReplacementConfirmed)
        : await createSubscription(accessToken, targetAccountId, "PAID", PRELAUNCH_PAID_TERM_MONTHS);
    await reloadSubscriptions().catch(() => undefined);
    void syncCommunity();
    return result;
  }

  /**
   * 맛객 프로필과 구독 관리 시트의 해지가 같은 안내와 새로고침을 쓰도록 한곳에서 처리합니다(묻는 창은 tasterData의
   * askEndSubscription). 무료 구독은 바로 끝내고, 유료 구독은 해지 예약(종료일까지 이용, freeAfterEnd면 끝나고 무료로 이어 감)합니다.
   * 아래 구독 바꾸기들은 서버에 저장된 뒤 성공을 알리고 목록을 다시 받습니다. 다시 받기 실패는 syncCommunity가 따로 알립니다.
   * 저장했으면 true, 실패를 알렸으면 false라 구독 관리 시트(SubscriptionManageSheet)가 실패 때 닫히지 않습니다.
   */
  async function endSubscription(subscription: ActiveSubscription, freeAfterEnd: boolean): Promise<boolean> {
    const isPaid = subscription.subscriptionType === "PAID" && !!subscription.endAt;
    try {
      if (isPaid) await updateSubscriptionRenewal(accessToken, subscription.subscriptionId, false, freeAfterEnd);
      else await cancelSubscription(accessToken, subscription.subscriptionId);
    } catch (cause) {
      notify({ kind: "error", title: "구독을 해지하지 못했어요", message: errorMessage(cause, RETRY_LATER_MESSAGE) });
      return false;
    }
    notify(
      isPaid
        ? {
            kind: "success",
            title: "해지를 예약했어요",
            message: `${formatDotDate(subscription.endAt)}까지 이용할 수 있어요.${freeAfterEnd ? " 그 뒤에는 무료 구독으로 이어 가요." : ""}`,
          }
        : { kind: "success", title: "구독을 해지했어요", message: "언제든 다시 구독할 수 있어요." },
    );
    await syncCommunity();
    return true;
  }

  /** 무료로 구독 중인 맛객을 유료로 바꿉니다(서버가 같은 구독을 유료로 바꿈, 무료 자리가 빔). 정식 결제 전이라 0원입니다. */
  async function upgradeToPaid(subscription: ActiveSubscription): Promise<boolean> {
    try {
      await createSubscription(accessToken, subscription.targetAccountId, "PAID", PRELAUNCH_PAID_TERM_MONTHS);
    } catch (cause) {
      notify({
        kind: "error",
        title: "유료 구독으로 바꾸지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
      return false;
    }
    notify({
      kind: "success",
      title: "유료 구독으로 바꿨어요",
      message: "정식 결제 전까지는 무료예요. 무료 자리가 비어 다른 맛객 한 명을 무료로 구독할 수 있어요.",
    });
    await syncCommunity();
    return true;
  }

  /** 유료 구독의 해지 예약을 취소해 자동 연장을 다시 켭니다(끝나고 무료로 이어 가기도 함께 풀림). */
  async function resumeSubscription(subscription: ActiveSubscription): Promise<boolean> {
    try {
      await updateSubscriptionRenewal(accessToken, subscription.subscriptionId, true, false);
    } catch (cause) {
      notify({
        kind: "error",
        title: "해지 예약을 취소하지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
      return false;
    }
    notify({
      kind: "success",
      title: "해지 예약을 취소했어요",
      message: `${formatDotDate(subscription.endAt)}부터 같은 기간으로 자동 연장돼요.`,
    });
    await syncCommunity();
    return true;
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
    try {
      setMyProfile(await saveMyProfile(accessToken, changes));
    } catch (cause) {
      // 여러 단계 중 앞 단계(글·태그)만 저장됐을 수 있으므로 서버 값을 다시 받아 화면을 맞춥니다. 안내는 부른 화면이 합니다(useProfileForm).
      refreshCommunity().catch(() => undefined);
      throw cause;
    }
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
    communityStatus,
    refreshCommunity,
    reloadTasters,
    reloadSubscriptions,
    requestTag,
    loadTagRequests,
    subscribe,
    endSubscription,
    resumeSubscription,
    upgradeToPaid,
    reportTaster: reportTasterById,
    saveProfile,
  };
}
