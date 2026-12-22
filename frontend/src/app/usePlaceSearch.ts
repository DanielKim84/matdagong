import { useCallback, useEffect, useState } from "react";
import type { Screen } from "../models/place";

/** 검색어를 지키는 화면입니다. 발견(#home·#map)과, 검색 결과에서 열었다가 돌아오는 맛집 상세입니다. */
const KEEPS_QUERY: ReadonlySet<Screen> = new Set(["home", "map", "place"]);

/**
 * 발견 검색어와 발견 목록을 다시 받을 차례(round)입니다. 목록·지도 핀은 발견 화면이 조건(검색어·지도 범위·거르기·정렬)대로 서버에서
 * 20곳씩 받습니다(screens/discover/useDiscoverList·useDiscoverPins, 2026-12-22 점검 3번). 기록을 저장·수정하면 App이 retry로 round를
 * 올려 발견 목록이 새 기록을 담아 다시 받게 합니다.
 * 검색 결과에서 맛집 상세를 보고 돌아와도 같은 결과를 이어 보도록 검색어를 두고, 다른 탭·화면으로 가면 비웁니다.
 */
export function usePlaceSearch(screen: Screen) {
  const [query, setQuery] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!KEEPS_QUERY.has(screen)) setQuery("");
  }, [screen]);

  const retry = useCallback(() => setRound((current) => current + 1), []);
  return { query, setQuery, round, retry };
}
