import { useEffect, useState } from "react";
import { nearbyEateryPager, nearbyKeywordPager } from "../services/kakao";
import { VISIT_RADIUS_LABEL, VISIT_RADIUS_METERS } from "../models/place";
import { errorMessage } from "../utils/errorMessage";
import type { Coordinates } from "../utils/geo";
import { usePlacePager } from "./usePlacePager";

const SEARCH_DELAY_MS = 450;
const SEARCH_MIN_LENGTH = 2;

/** 근처(1km 안)에 가게가 하나도 없을 때의 안내입니다(기록하기 1단계·빠른 저장이 같은 문구). */
export const NEARBY_EMPTY_MESSAGE = `지금 위치 ${VISIT_RADIUS_LABEL} 안에서 가게를 찾지 못했어요. 가게 근처에서 다시 열어 주세요.`;

/**
 * 현재 위치 1km 안의 카카오 장소를 이름·주소로 찾습니다. 입력을 멈추면 자동으로 찾습니다.
 * 검색어가 없을 때 보여 줄 근처 음식점·카페(nearby, 보드 11-01)도 위치를 얻으면 받아 둡니다.
 * 두 목록 모두 처음에 몇 곳만 받고, 목록 끝에 닿으면 loadMore로 이어 받습니다(hooks/usePlacePager).
 * 기록하기 1단계(PlaceStep)와 빠른 저장(components/QuickPlaceScreen)이 같이 씁니다. 근처 목록은 두 화면이 같은 세 상태로 그립니다:
 * 받는 중(nearbyPlaces.isLoading, 뼈대) · 못 받음(isNearbyFailed, "다시 불러오기"는 retryNearby) · 가게 없음(isNearbyEmpty,
 * NEARBY_EMPTY_MESSAGE).
 */
export function usePlaceSearch({
  location,
  setError,
}: {
  location: Coordinates | null;
  setError: (message: string) => void;
}) {
  const [placeSearch, setPlaceSearch] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const results = usePlacePager();
  const nearby = usePlacePager();
  // 근처 목록 첫 묶음의 결과(받는 중이면 null)와, "다시 불러오기"로 다시 받는 번호입니다.
  const [nearbyResult, setNearbyResult] = useState<"loaded" | "empty" | "failed" | null>(null);
  const [nearbyRound, setNearbyRound] = useState(0);

  async function findPlaces(keyword = placeSearch, isQuiet = false) {
    const query = keyword.trim();
    if (query.length < SEARCH_MIN_LENGTH) {
      if (!isQuiet) setError("가게 이름이나 주소를 두 글자 이상 입력해 주세요.");
      return;
    }
    if (!location) {
      if (!isQuiet) setError("현재 위치를 확인한 뒤 주변 장소를 검색해 주세요.");
      return;
    }
    setError("");
    try {
      if (await results.start(() => nearbyKeywordPager(query, location, VISIT_RADIUS_METERS))) setHasSearched(true);
    } catch (cause) {
      setError(errorMessage(cause, "장소를 찾지 못했어요."));
    }
  }

  function changePlaceSearch(value: string) {
    setPlaceSearch(value);
    setHasSearched(false);
    if (!value.trim()) results.clear();
  }

  /** 장소를 고르면 진행 중인 검색 결과를 버리고 검색 칸을 비웁니다. */
  function resetSearch() {
    results.clear();
    setPlaceSearch("");
    setHasSearched(false);
  }

  // 위치를 얻으면 근처 목록을 받습니다. 늦게 온 앞선 응답은 usePlacePager가 버려(first가 null) 결과를 바꾸지 않습니다.
  useEffect(() => {
    if (!location) return;
    setNearbyResult(null);
    nearby
      .start(() => nearbyEateryPager(location, VISIT_RADIUS_METERS))
      .then(
        (first) => {
          if (first) setNearbyResult(first.length ? "loaded" : "empty");
        },
        () => setNearbyResult("failed"),
      );
  }, [location, nearbyRound]);

  // 위치가 없거나 검색어가 짧으면 검색하지 않습니다. 이미 고른 장소가 있어도("장소 수정"으로 돌아와 새 이름을 칠 때) 찾습니다.
  // 장소를 고르면 resetSearch가 검색어를 비워 기다리던 검색도 함께 취소됩니다.
  useEffect(() => {
    if (!location || placeSearch.trim().length < SEARCH_MIN_LENGTH) return;
    const timer = window.setTimeout(() => void findPlaces(placeSearch, true), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [placeSearch, location]);

  return {
    placeSearch,
    changePlaceSearch,
    placeResults: results,
    nearbyPlaces: nearby,
    isNearbyFailed: nearbyResult === "failed",
    isNearbyEmpty: nearbyResult === "empty",
    retryNearby: () => setNearbyRound((value) => value + 1),
    hasSearched,
    isSearchingPlaces: results.isLoading,
    findPlaces,
    resetSearch,
  };
}
