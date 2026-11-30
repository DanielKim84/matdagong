import { useAppData } from "../../app/AppData";
import type { Place } from "../../models/place";
import { categoryOf, myMapPlaces, type MyPlaceCategory, type MyPlaceSources } from "../mymap/myMapModel";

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
 * 보이도록 모두 이것을 씁니다. 별로였던 곳은 별로였던 곳 화면에만 두려고 다녀온 곳에서 뺍니다(내 지도에서도 빠짐).
 */
export function useMyPlaceEntries(): MyPlaceEntry[] {
  const app = useAppData();
  return myPlaceEntries({
    myRecords: app.myRecords,
    knownPlaces: [...app.places, ...app.privatePlaces, ...app.myRecords, ...app.recentPlaces],
    likedPlaceIds: app.likedPlaceIds,
    visitedPlaceIds: app.visitedPlaceIds.filter((id) => !app.dislikedPlaceIds.includes(id)),
  });
}
