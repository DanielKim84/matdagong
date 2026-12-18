import { useState } from "react";

/**
 * 목록을 처음과 더 보기 때마다 이만큼씩 보여 줍니다. 앱의 줄·카드 목록(내 맛집 모음·최근 본 곳·기록할 곳·별로였던 곳·
 * 구독 목록·맛객 둘러보기·발견·내 지도 목록)과 카카오 가게 목록(usePlacePager, 카카오는 한 번에 15곳씩 주므로 모자라면 더 받아 채움)이
 * 같은 수를 씁니다(2026-12-14 사용자 결정: 목록형은 20으로 통일). 알림함·나를 구독한 사람은 서버가 같은 수(common ListSlice.APP_PAGE_SIZE)로
 * 나눠 주므로 이 훅 대신 받은 만큼 그리고 끝에서 다음 묶음을 받습니다(utils/cursorPage).
 */
export const LIST_PAGE_SIZE = 20;

/** 사진이 크고 한 칸이 화면을 많이 차지하는 피드 카드는 한 번에 이만큼만 그립니다(2026-12-14 사용자 결정: 큰 카드 목록은 더 적게). */
export const FEED_PAGE_SIZE = 10;

/**
 * 이미 받아 둔 목록을 pageSize(기본 LIST_PAGE_SIZE)씩 나눠 그립니다. 목록 끝의 ListMore가 화면에 들어오면 showMore로 다음 묶음을 더합니다.
 * resetKey가 바뀌면(칩·탭·조건을 바꿈) 처음 묶음부터 다시 보여 줍니다.
 */
export function useListPage<T>(items: T[], resetKey: unknown = null, pageSize = LIST_PAGE_SIZE) {
  const [limit, setLimit] = useState(pageSize);
  const [shownKey, setShownKey] = useState(resetKey);
  // 조건이 바뀐 그 그리기에서 바로 처음 묶음으로 돌립니다(효과를 기다리면 한 번 길게 그려졌다 줄어듦).
  if (shownKey !== resetKey) {
    setShownKey(resetKey);
    setLimit(pageSize);
  }
  return {
    shown: items.slice(0, limit),
    hasMore: items.length > limit,
    showMore: () => setLimit((current) => current + pageSize),
  };
}
