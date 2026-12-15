import { useCallback, useEffect, useState } from "react";
import { getTasterStats, type TasterRecordStats } from "../services/places";
import type { Screen } from "../models/place";

/** 맛객 숫자를 다시 받을 화면입니다(맛객 탭·구독 관리에 들어올 때 새 기록 수를 맞춤). */
const STATS_SCREENS: ReadonlySet<Screen> = new Set(["tasters", "subscriptions"]);

export type TasterStatsMap = Map<string, TasterRecordStats>;
export type TasterStatsStatus = "loading" | "failed" | "loaded";

/**
 * 맛객별 공개 기록 숫자(기록 수·카페 수)입니다. 서버가 세어 맛객별 숫자만 보냅니다(장소 모듈 PlaceBrowseService.tasterStats,
 * 2026-12-14 모든 장소를 받아 화면에서 세던 것을 바꿈). 공개 기록이 있는 맛객인지(맛객 탭 둘러보기·추천), "기록 N곳"과 분야에 씁니다.
 * 앱을 열 때와 맛객 탭·구독 관리에 들어올 때 다시 받습니다. 내 주변·내 지역 숫자는 맛객 탭이 위치·지역을 넣어 따로 받습니다.
 */
export function useTasterStats(accessToken: string, screen: Screen) {
  const [stats, setStats] = useState<TasterStatsMap>(() => new Map());
  const [status, setStatus] = useState<TasterStatsStatus>("loading");
  const [round, setRound] = useState(0);
  const isStatsScreen = STATS_SCREENS.has(screen);

  useEffect(() => {
    const controller = new AbortController();
    getTasterStats(accessToken, {}, controller.signal)
      .then((list) => {
        setStats(new Map(list.map((item) => [item.tasterId, item])));
        setStatus("loaded");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus((current) => (current === "loaded" ? current : "failed"));
      });
    return () => controller.abort();
  }, [accessToken, isStatsScreen, round]);

  const reload = useCallback(() => {
    setStatus((current) => (current === "failed" ? "loading" : current));
    setRound((current) => current + 1);
  }, []);
  return { stats, status, reload };
}
