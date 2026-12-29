import { useCallback, useState } from "react";

/**
 * 발견 검색어와 발견 목록을 다시 받을 차례(round)입니다. 목록·지도 핀은 발견 화면이 조건(검색어·지도 범위·거르기·정렬)대로 서버에서
 * 20곳씩 받습니다(screens/discover/useDiscoverList·useDiscoverPins, 2026-12-22 점검 3번). 기록을 저장·수정하면 App이 retry로 round를
 * 올려 발견 목록이 새 기록을 담아 다시 받게 합니다.
 * 검색어는 App이 들고 있어 맛집 상세·맛객 프로필을 다녀오거나 다른 탭에 갔다 와도 그대로입니다(앱을 켜 둔 동안, 2026-12-29 사용자
 * 결정: "맛집 보고 → 맛객 보고 → 구독" 길에서 찾던 결과를 잃지 않게). 지우는 것은 검색창의 X입니다.
 */
export function useDiscoverSearch() {
  const [query, setQuery] = useState("");
  const [round, setRound] = useState(0);

  const retry = useCallback(() => setRound((current) => current + 1), []);
  return { query, setQuery, round, retry };
}
