import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  MY_ACTIVITY_CHANGED_EVENT,
  getDislikedPlaces,
  getLikedPlaces,
  getMyPlaceRecords,
  getPlaces,
  getRecentPlaces,
  getVisitedPlaces,
  type PlaceMarks,
} from "../services/places";
import type { Place, RecentPlaces, Screen } from "../models/place";
import { errorMessage } from "../utils/errorMessage";
import { RETRY_LATER_MESSAGE, type AppNotice } from "./AppData";

/** 내 요약(기록·하트·다녀온 곳·별로였던 곳·최근 본 곳)을 다시 읽을 화면입니다. */
const MY_SUMMARY_SCREENS: Screen[] = ["my", "recent", "saved", "disliked"];

type Options = {
  accessToken: string;
  screen: Screen;
  notify: (notice: AppNotice) => void;
  /** 내 요약을 다시 읽을 때 공개 장소 목록도 함께 바꿉니다. */
  setPlaces: Dispatch<SetStateAction<Place[]>>;
  /** 내 요약을 다시 읽은 뒤 커뮤니티 정보(맛객 신뢰 % 등)도 맞춥니다. */
  refreshCommunity: () => Promise<void>;
};

/**
 * 내 맛집 상태(내 기록, 최근 본 곳, 하트, 다녀온 곳, 별로였던 곳, 가게에 들른 근거)입니다.
 * 처음 그릴 때 불러오고, 나 탭·모음·별로였던 곳 화면에 들어오거나 빠른 저장 같은 활동이 끝나면(MY_ACTIVITY_CHANGED_EVENT)
 * 다시 읽습니다.
 * 바꾸는 동작은 돌려준 setter로 App과 하트 선택이 맞춥니다.
 */
/** 하트한 날 · 다녀온 곳이 된 날 · 별로라고 한 날입니다(장소 ID → ISO-8601). AppData.markedAt으로 화면에 넘깁니다. */
export type MarkedAt = {
  liked: Record<string, string>;
  visited: Record<string, string>;
  disliked: Record<string, string>;
};

export function useMyPlaces({ accessToken, screen, notify, setPlaces, refreshCommunity }: Options) {
  const [myPlaceRecords, setMyPlaceRecords] = useState<Place[]>([]);
  const [recent, setRecentPlaces] = useState<RecentPlaces>({ places: [], viewedAt: {} });
  const [likedPlaceIds, setLikedPlaceIds] = useState<string[]>([]);
  const [visitedPlaceIds, setVisitedPlaceIds] = useState<string[]>([]);
  const [dislikedPlaceIds, setDislikedPlaceIds] = useState<string[]>([]);
  // 하트한 날 · 다녀온 곳이 된 날 · 별로라고 한 날(장소 ID별). 내 목록(가볼 곳 · 기록할 곳 · 별로였던 곳)의 날짜 띠에 씁니다.
  // 방금 하트한 곳처럼 아직 다시 받지 않은 곳은 시각이 없어, 목록이 "지금"으로 칩니다.
  const [markedAt, setMarkedAt] = useState<MarkedAt>({ liked: {}, visited: {}, disliked: {} });
  const applyMarks = useCallback((kind: keyof MarkedAt, marks: PlaceMarks) => {
    const setIds = { liked: setLikedPlaceIds, visited: setVisitedPlaceIds, disliked: setDislikedPlaceIds }[kind];
    setIds(marks.ids);
    setMarkedAt((current) => ({ ...current, [kind]: marks.markedAt }));
  }, []);
  // 가게에 들른 근거: 다녀온 곳(빠른 저장·기록이 늘 함께 남김)과 별로였던 곳입니다.
  // 장소 모듈 PlaceLikeService.requireVisitProof가 같은 두 목록으로 다시 확인합니다.
  const visitProofPlaceIds = useMemo(
    () => [...new Set([...visitedPlaceIds, ...dislikedPlaceIds])],
    [visitedPlaceIds, dislikedPlaceIds],
  );

  useEffect(() => {
    let active = true;
    Promise.all([getMyPlaceRecords(accessToken), getLikedPlaces(accessToken)])
      .then(([records, liked]) => {
        if (!active) return;
        setMyPlaceRecords(records);
        applyMarks("liked", liked);
      })
      .catch((cause: unknown) => {
        if (active)
          notify({
            kind: "error",
            title: "내 맛집 기록을 불러오지 못했어요",
            message: errorMessage(cause, RETRY_LATER_MESSAGE),
          });
      });
    // 다녀온 곳·별로였던 곳은 못 받아도 다른 내 맛집 목록은 보이도록 따로 받습니다.
    Promise.all([getVisitedPlaces(accessToken), getDislikedPlaces(accessToken)])
      .then(([visited, disliked]) => {
        if (!active) return;
        applyMarks("visited", visited);
        applyMarks("disliked", disliked);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [accessToken, notify]);

  useEffect(() => {
    let active = true;
    getRecentPlaces(accessToken)
      .then((items) => {
        if (active) setRecentPlaces(items);
      })
      .catch((cause: unknown) => {
        if (active)
          notify({
            kind: "error",
            title: "최근 본 맛집을 불러오지 못했어요",
            message: errorMessage(cause, RETRY_LATER_MESSAGE),
          });
      });
    return () => {
      active = false;
    };
  }, [accessToken, notify]);

  const refreshMySummary = useCallback(async () => {
    const [records, likedIds, visitedIds, dislikedIds, recent, placeList] = await Promise.allSettled([
      getMyPlaceRecords(accessToken),
      getLikedPlaces(accessToken),
      // 빠른 저장·기록을 하면 다녀온 곳이 되므로 함께 다시 읽어, 그 가게를 바로 기록하거나 '별로였어요'를 고를 수 있게 합니다.
      getVisitedPlaces(accessToken),
      getDislikedPlaces(accessToken),
      getRecentPlaces(accessToken),
      getPlaces(accessToken, ""),
    ]);
    if (records.status === "fulfilled") setMyPlaceRecords(records.value);
    if (likedIds.status === "fulfilled") applyMarks("liked", likedIds.value);
    if (visitedIds.status === "fulfilled") applyMarks("visited", visitedIds.value);
    if (dislikedIds.status === "fulfilled") applyMarks("disliked", dislikedIds.value);
    if (recent.status === "fulfilled") setRecentPlaces(recent.value);
    if (placeList.status === "fulfilled") setPlaces(placeList.value);
    await refreshCommunity();
  }, [accessToken, refreshCommunity, setPlaces, applyMarks]);

  useEffect(() => {
    if (MY_SUMMARY_SCREENS.includes(screen)) void refreshMySummary().catch(() => {});
    const refreshAfterActivityChange = () => void refreshMySummary().catch(() => {});
    window.addEventListener(MY_ACTIVITY_CHANGED_EVENT, refreshAfterActivityChange);
    return () => window.removeEventListener(MY_ACTIVITY_CHANGED_EVENT, refreshAfterActivityChange);
  }, [screen, refreshMySummary]);

  return {
    myPlaceRecords,
    setMyPlaceRecords,
    recentPlaces: recent.places,
    recentViewedAt: recent.viewedAt,
    setRecentPlaces,
    likedPlaceIds,
    setLikedPlaceIds,
    visitedPlaceIds,
    setVisitedPlaceIds,
    dislikedPlaceIds,
    setDislikedPlaceIds,
    markedAt,
    applyMarks,
    visitProofPlaceIds,
  };
}
