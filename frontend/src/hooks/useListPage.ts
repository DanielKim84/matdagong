import { useState } from "react";

/**
 * 목록을 처음과 더 보기 때마다 이만큼씩 보여 줍니다. 앱의 모든 목록(내 맛집 모음·최근 본 곳·기록할 곳·별로였던 곳·
 * 알림·구독 목록·피드·맛객 둘러보기·발견·내 지도 목록)과 카카오 가게 목록(usePlacePager)이 같은 수를 씁니다.
 */
export const LIST_PAGE_SIZE = 20;

/**
 * 이미 받아 둔 목록을 LIST_PAGE_SIZE씩 나눠 그립니다. 목록 끝의 ListMore가 화면에 들어오면 showMore로 다음 묶음을 더합니다.
 * resetKey가 바뀌면(칩·탭·조건을 바꿈) 처음 묶음부터 다시 보여 줍니다.
 */
export function useListPage<T>(items: T[], resetKey: unknown = null) {
  const [limit, setLimit] = useState(LIST_PAGE_SIZE);
  const [shownKey, setShownKey] = useState(resetKey);
  // 조건이 바뀐 그 그리기에서 바로 처음 묶음으로 돌립니다(효과를 기다리면 한 번 길게 그려졌다 줄어듦).
  if (shownKey !== resetKey) {
    setShownKey(resetKey);
    setLimit(LIST_PAGE_SIZE);
  }
  return {
    shown: items.slice(0, limit),
    hasMore: items.length > limit,
    showMore: () => setLimit((current) => current + LIST_PAGE_SIZE),
  };
}
