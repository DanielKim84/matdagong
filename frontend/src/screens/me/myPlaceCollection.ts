import { useEffect, useMemo, useRef, useState } from "react";
import { useAppData } from "../../app/AppData";
import { useMyPlaceChanged } from "../../app/myPlaceChanges";
import { rememberPlacePreviews } from "../../app/placePreviews";
import { lookupKakaoPlaces, type ProviderMatch } from "../../services/places";
import { categoryOfServer, type MyPlaceCategory } from "../mymap/myMapModel";

/**
 * 카카오 가게 id → 맛다공에 있는 그 가게(내 갈래 · 목록 줄)입니다(서버 MyPlaceService.lookup). 카카오 가게 목록(기록하기 1단계 · 빠른
 * 저장 · 내 지도와 발견의 가게 검색)이 내 갈래 알약·맛다공 기록 사진·기록 수를 붙이고, 고르면 맛다공 상세로 잇는 데 씁니다. 그동안은
 * 앱이 들고 있던 내 장소 전체에서 찾았는데(2026-12-22 점검 7번 전), 이제 화면에 보이는 가게만 서버에 묻습니다. 한 번 물은 가게는
 * 다시 묻지 않고, 내 장소가 바뀌면(app/myPlaceChanges) 보이는 가게를 다시 묻습니다. 맛다공에 없는 가게는 맵에 없습니다.
 */
export function useKakaoMatches(kakaoIds: string[]): ReadonlyMap<string, ProviderMatch> {
  const { accessToken } = useAppData();
  const [matches, setMatches] = useState<ReadonlyMap<string, ProviderMatch>>(new Map());
  const [round, setRound] = useState(0);
  const asked = useRef(new Set<string>());
  const key = [...new Set(kakaoIds)].sort().join(",");

  useEffect(() => {
    if (!key) return;
    const ids = key.split(",").filter((id) => !asked.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    const controller = new AbortController();
    lookupKakaoPlaces(accessToken, ids, controller.signal)
      .then((found) => {
        rememberPlacePreviews(found.map((match) => match.place));
        setMatches((current) => {
          const next = new Map(current);
          ids.forEach((id) => next.delete(id));
          found.forEach((match) => next.set(match.providerPlaceId, match));
          return next;
        });
      })
      .catch(() => {
        // 못 물은 가게는 다음에 다시 묻습니다(알약·사진 없이 그립니다).
        ids.forEach((id) => asked.current.delete(id));
      });
    return () => controller.abort();
  }, [accessToken, key, round]);

  useMyPlaceChanged(() => {
    asked.current.clear();
    setRound((value) => value + 1);
  });
  return matches;
}

/**
 * 카카오 가게 id → 내 장소 갈래입니다(나 탭·내 지도와 같은 서버 기준). 기록하기 1단계와 빠른 저장의 가게 목록이 함께 씁니다. 빠른
 * 저장한 가게는 다녀온 곳 갈래로 옵니다(빠른 저장은 늘 다녀온 곳을 함께 남김).
 */
export function kakaoPlaceGroups(matches: ReadonlyMap<string, ProviderMatch>): Map<string, MyPlaceCategory> {
  const groups = new Map<string, MyPlaceCategory>();
  matches.forEach((match, kakaoId) => {
    if (match.category) groups.set(kakaoId, categoryOfServer(match.category));
  });
  return groups;
}

/** useKakaoMatches와 kakaoPlaceGroups를 함께 씁니다(가게 목록 id들 → 매치·갈래). */
export function useKakaoPlaceGroups(kakaoIds: string[]) {
  const matches = useKakaoMatches(kakaoIds);
  const groups = useMemo(() => kakaoPlaceGroups(matches), [matches]);
  return { matches, groups };
}

/** 이미 내 기록이 있는 가게는 빼고, 기록할 곳·가볼 곳은 받은 순서(가까운 순)를 지킨 채 위로 올립니다. */
export function orderByMyPlaces<T extends { id: string }>(results: T[], groups: Map<string, MyPlaceCategory>): T[] {
  const unrecorded = results.filter((result) => groups.get(result.id) !== "record");
  return [
    ...unrecorded.filter((result) => groups.has(result.id)),
    ...unrecorded.filter((result) => !groups.has(result.id)),
  ];
}
