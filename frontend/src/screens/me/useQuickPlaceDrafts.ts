import { useMemo, useState } from "react";
import { useAppData } from "../../app/AppData";
import { notifyMyPlaceChanged } from "../../app/myPlaceChanges";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import {
  deleteQuickPlaceDraft,
  forgetVisitedPlace,
  type MyPlaceQuery,
  type QuickPlaceDraft,
} from "../../services/places";
import type { PlaceSummary } from "../../models/place";
import { periodRange, type Period } from "../../utils/dateGroups";
import { errorMessage } from "../../utils/errorMessage";

/**
 * 기록할 곳 한 곳: 다녀왔지만 아직 기록을 안 쓴 곳입니다. 빠른 저장한 곳(draft 있음)과, 기록을 지워 다녀온 곳으로만 남은 곳이 함께
 * 들어갑니다. 빠른 저장은 늘 다녀온 곳을 함께 남기므로(장소 모듈 QuickDraftService) 모든 줄에 맛다공 장소가 있습니다.
 */
export type ToRecordItem = {
  key: string;
  name: string;
  /** 빠른 저장한 시각, 아니면 다녀온 곳이 된 시각. 기간 띠에 씁니다. */
  at: string;
  placeId: string;
  place: PlaceSummary;
  draft?: QuickPlaceDraft;
};

/**
 * 기록할 곳(#drafts) 목록과 지우기입니다. 다녀온 곳 갈래(별로였던 곳 제외)에 빠른 저장 정보를 붙여 서버가 고른 기간 안을 빠른 저장한
 * 때(없으면 다녀온 곳이 된 때) 최신순으로 20곳씩 나눠 줍니다(MyPlaceService.list TO_RECORD, useMyPlaceList, 2026-12-22 점검 7번).
 * period가 null이면 전체입니다. 지우면 그 한 곳만 알려(app/myPlaceChanges) 목록·나 탭 수가 그 줄만 고칩니다.
 */
export function useQuickPlaceDrafts(period: Period | null) {
  const app = useAppData();
  const [error, setError] = useState("");
  const [deletingKey, setDeletingKey] = useState("");
  const query = useMemo<MyPlaceQuery>(() => ({ kind: "TO_RECORD", ...(period ? periodRange(period) : {}) }), [period]);
  const list = useMyPlaceList(query);
  const items: ToRecordItem[] = list.items.map((item) => ({
    key: item.place.id,
    name: item.place.name,
    at: item.at,
    placeId: item.place.id,
    place: item.place,
    draft: item.draft ?? undefined,
  }));

  /**
   * 기록할 곳에서 뺍니다(지우기 시트에서 고른 대로). 그냥 지우면 다녀온 곳에서도 빠지고(서버가 그 가게의 빠른 저장도 함께 지움),
   * 별로였어요(asDisliked)면 먼저 별로였던 곳으로 남긴 뒤 빠른 저장을 지웁니다(별로였던 곳이 들른 근거로 남아 지도에서 빠짐).
   */
  async function remove(item: ToRecordItem, asDisliked = false) {
    if (asDisliked && !(await app.actions.markDisliked(item.placeId))) return;
    setDeletingKey(item.key);
    setError("");
    try {
      if (!asDisliked) {
        await forgetVisitedPlace(app.accessToken, item.placeId);
        notifyMyPlaceChanged(item.placeId, { visited: false });
      } else if (item.draft) {
        await deleteQuickPlaceDraft(app.accessToken, item.draft.providerPlaceId, item.draft.providerCode);
        notifyMyPlaceChanged(item.placeId);
      }
    } catch (cause) {
      setError(errorMessage(cause, "기록할 곳에서 빼지 못했어요."));
    } finally {
      setDeletingKey("");
    }
  }

  return { list, items, error, deletingKey, remove };
}
