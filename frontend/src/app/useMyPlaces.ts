import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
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
  /** 발견 검색창의 검색어입니다. 장소 목록을 다시 받을 때 같은 검색어로 받아 검색 결과가 전체 목록으로 바뀌지 않게 합니다. */
  query: string;
  /** 내 요약을 다시 읽은 뒤 커뮤니티 정보(맛객 신뢰 % 등)도 맞춥니다. */
  refreshCommunity: () => Promise<void>;
};

/** 하트한 날 · 다녀온 곳이 된 날 · 별로라고 한 날입니다(장소 ID → ISO-8601). AppData.markedAt으로 화면에 넘깁니다. */
export type MarkedAt = {
  liked: Record<string, string>;
  visited: Record<string, string>;
  disliked: Record<string, string>;
};

/**
 * 내 맛집 상태를 처음 불러온 결과: 불러오는 중 · 못 받음 · 받음입니다. AppData.myPlacesStatus로 넘겨 나 탭 목록(모음 · 별로였던 곳 ·
 * 최근 본 곳)과 기록 수정(#register/<id>)이 봅니다. 지도 검색 상태(AppData.isLoading)와 따로입니다.
 */
export type MyPlacesStatus = "loading" | "failed" | "loaded";

/** 내 요약(기록 · 하트 · 다녀온 곳 · 별로였던 곳 · 최근 본 곳)을 한꺼번에 받습니다. 하나가 실패해도 나머지는 받습니다. */
function fetchMySummary(accessToken: string) {
  return Promise.allSettled([
    getMyPlaceRecords(accessToken),
    getLikedPlaces(accessToken),
    // 빠른 저장·기록을 하면 다녀온 곳이 되므로 함께 다시 읽어, 그 가게를 바로 기록하거나 '별로였어요'를 고를 수 있게 합니다.
    getVisitedPlaces(accessToken),
    getDislikedPlaces(accessToken),
    getRecentPlaces(accessToken),
  ]);
}

/**
 * 내 맛집 상태(내 기록, 최근 본 곳, 하트, 다녀온 곳, 별로였던 곳, 가게에 들른 근거)입니다.
 * 처음 그릴 때 불러오고(status · 실패하면 reload), 나 탭·모음·별로였던 곳 화면에 들어오거나 빠른 저장 같은 활동이 끝나면
 * (MY_ACTIVITY_CHANGED_EVENT) 다시 읽습니다.
 * 바꾸는 동작은 돌려준 setter로 App과 하트 선택이 맞춥니다.
 */
export function useMyPlaces({ accessToken, screen, notify, setPlaces, query, refreshCommunity }: Options) {
  // 검색어가 바뀔 때마다 활동 알림 구독을 다시 걸지 않도록 마지막 검색어만 들고 있습니다.
  const queryRef = useRef(query);
  queryRef.current = query;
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

  const [status, setStatus] = useState<MyPlacesStatus>("loading");
  // 화면의 "다시 불러오기"가 늘리는 횟수입니다. 0이면 앱을 처음 연 불러오기입니다.
  const [loadRound, setLoadRound] = useState(0);

  /** 받은 내 요약 가운데 받은 것만 반영하고, 못 받은 것이 있으면 그 실패를 돌려줍니다(다른 목록은 그대로 보이게). */
  const applyMySummary = useCallback(
    (summary: Awaited<ReturnType<typeof fetchMySummary>>): PromiseRejectedResult | undefined => {
      const [records, likedIds, visitedIds, dislikedIds, recentItems] = summary;
      if (records.status === "fulfilled") setMyPlaceRecords(records.value);
      if (likedIds.status === "fulfilled") applyMarks("liked", likedIds.value);
      if (visitedIds.status === "fulfilled") applyMarks("visited", visitedIds.value);
      if (dislikedIds.status === "fulfilled") applyMarks("disliked", dislikedIds.value);
      if (recentItems.status === "fulfilled") setRecentPlaces(recentItems.value);
      return summary.find((result): result is PromiseRejectedResult => result.status === "rejected");
    },
    [applyMarks],
  );

  useEffect(() => {
    let active = true;
    setStatus("loading");
    void fetchMySummary(accessToken).then((summary) => {
      if (!active) return;
      const failure = applyMySummary(summary);
      setStatus(failure ? "failed" : "loaded");
      // 안내창은 앱을 처음 열 때만 띄웁니다. 화면의 "다시 불러오기"가 또 실패하면 그 화면의 오류 안내만 둡니다.
      if (failure && loadRound === 0)
        notify({
          kind: "error",
          title: "내 맛집 기록을 불러오지 못했어요",
          message: errorMessage(failure.reason, RETRY_LATER_MESSAGE),
        });
    });
    return () => {
      active = false;
    };
  }, [accessToken, notify, applyMySummary, loadRound]);

  const refreshMySummary = useCallback(async () => {
    const [summary, placeList] = await Promise.all([
      fetchMySummary(accessToken),
      getPlaces(accessToken, queryRef.current.trim()).catch(() => null),
    ]);
    // 처음 불러오기가 실패했어도 나 탭 화면에 들어와 다시 읽은 것이 모두 받아지면 오류 안내를 거둡니다.
    if (!applyMySummary(summary)) setStatus("loaded");
    if (placeList) setPlaces(placeList);
    await refreshCommunity();
  }, [accessToken, refreshCommunity, setPlaces, applyMySummary]);

  useEffect(() => {
    if (MY_SUMMARY_SCREENS.includes(screen)) void refreshMySummary().catch(() => {});
    const refreshAfterActivityChange = () => void refreshMySummary().catch(() => {});
    window.addEventListener(MY_ACTIVITY_CHANGED_EVENT, refreshAfterActivityChange);
    return () => window.removeEventListener(MY_ACTIVITY_CHANGED_EVENT, refreshAfterActivityChange);
  }, [screen, refreshMySummary]);

  const reload = useCallback(() => setLoadRound((round) => round + 1), []);

  return {
    status,
    reload,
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
