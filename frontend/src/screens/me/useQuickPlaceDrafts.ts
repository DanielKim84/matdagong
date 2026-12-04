import { useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import {
  MY_ACTIVITY_CHANGED_EVENT,
  deleteQuickPlaceDraft,
  forgetVisitedPlace,
  getQuickPlaceDrafts,
  type QuickPlaceDraft,
} from "../../services/places";
import type { Place } from "../../models/place";
import { errorMessage } from "../../utils/errorMessage";

/**
 * 기록할 곳 한 곳: 다녀왔지만 아직 기록을 안 쓴 곳입니다. 빠른 저장한 곳(draft)과, 기록을 지워 다녀온 곳으로만 남은 곳(place만)이
 * 함께 들어갑니다. placeId는 맛다공 장소 ID로 별로였어요·다녀온 곳에서 빼기에 쓰고, 찾지 못한 빠른 저장이면 null입니다.
 */
export type ToRecordItem = {
  key: string;
  name: string;
  category: string | null;
  address: string;
  /** 지번 주소. 동네 이름(placeNeighborhood)을 찾는 데 씁니다(대표 주소는 도로명일 때가 많아 동이 없음). */
  lotAddress: string | null;
  /** 빠른 저장한 시각, 아니면 다녀온 곳이 된 시각. 기간 띠에 씁니다. */
  at: string | undefined;
  placeId: string | null;
  place?: Place;
  draft?: QuickPlaceDraft;
};

/**
 * 기록할 곳(#drafts) 목록과 지우기입니다. 다녀온 곳 갈래(me/myPlaceCollection의 visited, 별로였던 곳 제외)에 빠른 저장 정보를
 * 붙이고, 장소 목록에서 아직 못 찾은 빠른 저장도 넣습니다. 빠른 저장은 내 활동이 바뀌면(MY_ACTIVITY_CHANGED_EVENT) 조용히 다시 받습니다.
 */
export function useQuickPlaceDrafts(visitedPlaces: Place[]) {
  const app = useAppData();
  const [drafts, setDrafts] = useState<QuickPlaceDraft[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingKey, setDeletingKey] = useState("");

  useEffect(() => {
    let active = true;
    async function load(shouldShowLoading: boolean) {
      if (shouldShowLoading) setIsLoading(true);
      try {
        const items = await getQuickPlaceDrafts(app.accessToken);
        if (!active) return;
        setDrafts(items);
        setIsLoaded(true);
        setError("");
      } catch (cause) {
        // 실패하면 0곳으로 오해하지 않도록 개수를 미확인 상태로 둡니다.
        if (active) setError(errorMessage(cause, "기록할 곳을 불러오지 못했어요."));
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void load(true);
    const refresh = () => void load(false);
    window.addEventListener(MY_ACTIVITY_CHANGED_EVENT, refresh);
    return () => {
      active = false;
      window.removeEventListener(MY_ACTIVITY_CHANGED_EVENT, refresh);
    };
  }, [app.accessToken]);

  const draftOf = (place: Place) => drafts.find((draft) => draft.placeId === place.id);
  const fromPlaces: ToRecordItem[] = visitedPlaces.map((place) => {
    const draft = draftOf(place);
    return {
      key: place.id,
      name: place.name,
      category: place.category,
      address: place.address,
      lotAddress: place.lotAddress,
      at: draft?.savedAt ?? app.markedAt.visited[place.id],
      placeId: place.id,
      place,
      draft,
    };
  });
  const knownIds = new Set(visitedPlaces.map((place) => place.id));
  const draftOnly: ToRecordItem[] = drafts
    .filter((draft) => !draft.placeId || !knownIds.has(draft.placeId))
    .filter((draft) => !draft.placeId || !app.dislikedPlaceIds.includes(draft.placeId))
    .map((draft) => ({
      key: `${draft.providerCode}:${draft.providerPlaceId}`,
      name: draft.placeName,
      category: draft.category,
      address: draft.address,
      lotAddress: draft.lotAddress,
      at: draft.savedAt,
      placeId: draft.placeId,
      draft,
    }));
  // 최신순(빠른 저장한 시각 · 다녀온 곳이 된 시각)
  const items = [...fromPlaces, ...draftOnly].sort((left, right) => (right.at ?? "").localeCompare(left.at ?? ""));

  /**
   * 기록할 곳에서 뺍니다(지우기 시트에서 고른 대로). 그냥 지우면 다녀온 곳에서도 빠지고(서버가 그 가게의 빠른 저장도 함께 지움),
   * 별로였어요(asDisliked)면 먼저 별로였던 곳으로 남긴 뒤 빠른 저장을 지웁니다(별로였던 곳이 들른 근거로 남아 지도에서 빠짐).
   */
  async function remove(item: ToRecordItem, asDisliked = false) {
    if (asDisliked && !(item.placeId && (await app.actions.markDisliked(item.placeId)))) return;
    setDeletingKey(item.key);
    setError("");
    try {
      if (!asDisliked && item.placeId) await forgetVisitedPlace(app.accessToken, item.placeId);
      else if (item.draft)
        await deleteQuickPlaceDraft(app.accessToken, item.draft.providerPlaceId, item.draft.providerCode);
      if (item.draft) setDrafts((current) => current.filter((draft) => draft !== item.draft));
      // 다녀온 곳·별로였던 곳이 바뀌므로 내 지도·나 탭 수를 다시 읽게 합니다.
      window.dispatchEvent(new Event(MY_ACTIVITY_CHANGED_EVENT));
    } catch (cause) {
      setError(errorMessage(cause, "기록할 곳에서 빼지 못했어요."));
    } finally {
      setDeletingKey("");
    }
  }

  return { items, isLoaded, isLoading, error, deletingKey, remove };
}
