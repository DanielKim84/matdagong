import { useMemo } from "react";
import { useAppData } from "./AppData";

/**
 * 내 기록이 있는 장소 ID 모음입니다. 내 기록이 있는 곳은 하트(가볼 곳)를 쓰지 않으므로(useLikeChoice가 막음) 하트 대신
 * "내 기록"을 보여 주거나 하트를 숨깁니다. 발견 목록(DiscoverPlaceList) · 피드 카드 ⋯(FeedCard) · 스토리(StoryViewer)가 같이 씁니다.
 */
export function useMyRecordIds(): ReadonlySet<string> {
  const { myRecords } = useAppData();
  return useMemo(() => new Set(myRecords.map((place) => place.id)), [myRecords]);
}
