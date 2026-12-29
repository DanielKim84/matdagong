import { useEffect, useState } from "react";
import { usePlacePager } from "../../hooks/usePlacePager";
import { nearbyEateryPager, nearbyKeywordPager } from "../../services/kakao";
import { VISIT_RADIUS_METERS } from "../../models/place";
import { errorMessage } from "../../utils/errorMessage";
import type { Coordinates } from "../../utils/geo";

const SEARCH_DELAY_MS = 450;
const SEARCH_MIN_LENGTH = 2;

/**
 * 현재 위치 1km 안의 카카오 장소를 이름·주소로 찾습니다. 입력을 멈추면 자동으로 찾습니다.
 * 검색어가 없을 때 보여 줄 근처 음식점·카페(nearby, 보드 11-01)도 위치를 얻으면 받아 둡니다.
 * 두 목록 모두 처음에 몇 곳만 받고, 목록 끝에 닿으면 loadMore로 이어 받습니다(hooks/usePlacePager).
 * 기록하기 1단계(PlaceStep)와 빠른 저장(components/QuickPlaceScreen)이 같이 씁니다. 빠른 저장은 근처 목록을 스스로 받으므로
 * (못 받으면 "다시 불러오기"를 보여 줌) hasNearby를 꺼서 검색만 씁니다.
 */
export function usePlaceSearch({
  location,
  setError,
  hasNearby = true,
}: {
  location: Coordinates | null;
  setError: (message: string) => void;
  hasNearby?: boolean;
}) {
  const [placeSearch, setPlaceSearch] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const results = usePlacePager();
  const nearby = usePlacePager();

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

  // 근처 목록은 보여 주기만 하는 덤이라 못 받아도 알리지 않습니다(검색은 그대로 할 수 있음).
  useEffect(() => {
    if (!location || !hasNearby) return;
    nearby.start(() => nearbyEateryPager(location, VISIT_RADIUS_METERS)).catch(() => undefined);
  }, [location]);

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
    hasSearched,
    isSearchingPlaces: results.isLoading,
    findPlaces,
    resetSearch,
  };
}
