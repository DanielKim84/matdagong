import { useMemo } from "react";
import { useAppData } from "../../app/AppData";
import { KAKAO_PROVIDER_CODE, type Place } from "../../models/place";
import type { QuickPlaceDraft } from "../../services/places";
import { categoryOf, myMapPlaces, type MyPlaceCategory, type MyPlaceSources } from "../mymap/myMapModel";

/**
 * 내 장소를 모을 재료입니다. 나 탭 · 내 맛집 모음 · 기록할 곳(useMyPlaceEntries)과 내 지도가 같은 목록·순서로 장소를 찾도록
 * 한 곳에서 만듭니다. 별로였던 곳은 별로였던 곳 화면에만 두려고 다녀온 곳에서 뺍니다.
 */
export function useMyPlaceSources(): MyPlaceSources {
  const {
    places,
    markedPlaces,
    privatePlaces,
    myRecords,
    recentPlaces,
    likedPlaceIds,
    visitedPlaceIds,
    dislikedPlaceIds,
  } = useAppData();
  return useMemo(
    () => ({
      myRecords,
      // 가볼 곳 · 다녀온 곳의 가게 정보는 내가 표시한 장소(/places/marked)에서 찾고, 방금 하트해 아직 다시 받지 않은 곳은
      // 발견에서 받은 장소(places)에서 찾습니다.
      knownPlaces: [...markedPlaces, ...places, ...privatePlaces, ...myRecords, ...recentPlaces],
      likedPlaceIds,
      visitedPlaceIds: visitedPlaceIds.filter((id) => !dislikedPlaceIds.includes(id)),
    }),
    [places, markedPlaces, privatePlaces, myRecords, recentPlaces, likedPlaceIds, visitedPlaceIds, dislikedPlaceIds],
  );
}

/**
 * 내 맛집 모음의 묶음 계산입니다. 내 지도(myMapPlaces · categoryOf)와 같은 세 갈래(내 기록 · 다녀온 곳 · 가볼 곳)로 나눕니다.
 * 한 장소는 내 기록 → 다녀온 곳 → 가볼 곳 순서로 한 갈래에만 들어갑니다. hasRecord는 내 기록이 있는 곳입니다.
 */
type MyPlaceEntry = { place: Place; group: MyPlaceCategory; hasRecord: boolean };

function myPlaceEntries(sources: MyPlaceSources): MyPlaceEntry[] {
  return myMapPlaces(sources).map((entry) => ({
    place: entry.place,
    group: categoryOf(entry),
    hasRecord: entry.kind === "own",
  }));
}

/**
 * 지금 앱 데이터로 만든 내 맛집 모음입니다. 나 탭 숫자 칸, 내 맛집 모음(가볼 곳 · 내 기록), 기록할 곳(다녀온 곳)이 같은 수를
 * 보이도록 모두 이것을 씁니다(내 지도는 같은 재료 useMyPlaceSources로 마커 모양까지 만듦).
 */
export function useMyPlaceEntries(): MyPlaceEntry[] {
  const sources = useMyPlaceSources();
  return useMemo(() => myPlaceEntries(sources), [sources]);
}

/** 빠른 저장 목록이 없을 때 쓰는 빈 목록(매번 새 배열이면 useMemo가 매번 다시 계산함) */
const NO_DRAFTS: QuickPlaceDraft[] = [];

/**
 * 카카오 가게 id → 내 장소 갈래(나 탭·내 지도와 같은 useMyPlaceEntries 기준)입니다. 기록하기 1단계와 빠른 저장의 가게 목록이 함께 씁니다.
 * 기록할 곳은 아직 장소 정보가 없는 빠른 저장(drafts)도 넣습니다.
 */
export function useKakaoPlaceGroups(drafts: QuickPlaceDraft[] = NO_DRAFTS): Map<string, MyPlaceCategory> {
  const myPlaces = useMyPlaceEntries();
  return useMemo(() => {
    const groups = new Map<string, MyPlaceCategory>();
    myPlaces.forEach(({ place, group }) => {
      if (place.providerCode === KAKAO_PROVIDER_CODE) groups.set(place.providerPlaceId, group);
    });
    drafts.forEach((draft) => {
      if (draft.providerCode === KAKAO_PROVIDER_CODE && !groups.has(draft.providerPlaceId)) {
        groups.set(draft.providerPlaceId, "visited");
      }
    });
    return groups;
  }, [myPlaces, drafts]);
}

/** 이미 내 기록이 있는 가게는 빼고, 기록할 곳·가볼 곳은 받은 순서(가까운 순)를 지킨 채 위로 올립니다. */
export function orderByMyPlaces<T extends { id: string }>(results: T[], groups: Map<string, MyPlaceCategory>): T[] {
  const unrecorded = results.filter((result) => groups.get(result.id) !== "record");
  return [
    ...unrecorded.filter((result) => groups.has(result.id)),
    ...unrecorded.filter((result) => !groups.has(result.id)),
  ];
}
