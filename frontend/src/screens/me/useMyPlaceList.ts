import { useCallback } from "react";
import { useAppData } from "../../app/AppData";
import { authorIdsOf } from "../../app/enrichPlaces";
import { useMyPlaceChanged } from "../../app/myPlaceChanges";
import { rememberPlacePreviews } from "../../app/placePreviews";
import { useCursorList } from "../../hooks/useCursorList";
import { getMyPlacePage, type MyPlaceItem, type MyPlacePage, type MyPlaceQuery } from "../../services/places";
import { distanceMeters, type Coordinates } from "../../utils/geo";

/** 전체 목록(ALL)의 갈래 순서입니다(서버 MyPlaceService가 줄 세우는 순서: 내 기록 → 다녀온 곳 → 가볼 곳). */
const CATEGORY_RANK: Record<string, number> = { RECORD: 0, VISITED: 1, WISH: 2 };

/**
 * 서버와 같은 순서에서 left가 right보다 앞인지입니다: 가까운 순(near)이면 그 위치에서 가까운 곳 먼저(같으면 장소 ID 작은 것부터),
 * 아니면 전체 목록은 갈래 순서, 그다음 최근 것부터(같으면 장소 ID 큰 것부터)입니다.
 */
function comesBefore(left: MyPlaceItem, right: MyPlaceItem, ranked: boolean, near: Coordinates | null): boolean {
  if (near) {
    const gap = distanceMeters(near, left.place) - distanceMeters(near, right.place);
    return gap !== 0 ? gap < 0 : left.place.id < right.place.id;
  }
  if (ranked) {
    const rank = (CATEGORY_RANK[left.category ?? ""] ?? 3) - (CATEGORY_RANK[right.category ?? ""] ?? 3);
    if (rank !== 0) return rank < 0;
  }
  if (left.at !== right.at) return Date.parse(left.at) > Date.parse(right.at);
  return left.place.id > right.place.id;
}

/**
 * 내 장소 목록(가볼 곳 · 내 기록 · 기록할 곳 · 별로였던 곳 · 최근 본 곳 · 전체)을 서버가 조건대로 20곳씩 나눠 주는 대로 받습니다
 * (서버 MyPlaceService.list, hooks/useCursorList). 조건(query)이 바뀌면 첫 묶음부터 다시 받습니다.
 *
 * 하트·기록·빠른 저장처럼 내 장소 한 곳이 바뀌면(app/myPlaceChanges) 목록 전체를 다시 받지 않고 그 한 곳만 같은 조건으로 다시 물어,
 * 조건에 맞으면 서버와 같은 순서 자리에 넣고(받아 둔 목록 뒤쪽이면 다음 묶음에서 옴) 맞지 않으면 그 줄을 뺍니다. 수·칩(첫 묶음 값)도
 * 그 응답으로 바꿉니다. 받은 줄의 대표 맛객 프로필은 받아 두고(작성자 얼굴·신뢰 %), 맛집 상세를 응답 전에 잠깐 그리도록 줄을 기억합니다.
 * query가 null이면 묻지 않습니다.
 */
export function useMyPlaceList(query: MyPlaceQuery | null) {
  const app = useAppData();
  const { accessToken, isMyTasterId } = app;
  const { requestTasters } = app.actions;
  const key = query ? JSON.stringify(query) : "";
  const received = useCallback(
    (items: MyPlaceItem[]) => {
      const places = items.map((item) => item.place);
      rememberPlacePreviews(places);
      const authors = authorIdsOf(places, isMyTasterId);
      if (authors.length) requestTasters(authors);
    },
    [isMyTasterId, requestTasters],
  );
  const list = useCursorList<MyPlaceItem, MyPlacePage>({
    key,
    fetchPage: (cursor, signal) => getMyPlacePage(accessToken, JSON.parse(key) as MyPlaceQuery, cursor, signal),
    idOf: (item) => item.place.id,
    onReceived: received,
  });
  const { update } = list;

  useMyPlaceChanged(({ placeId }) => {
    if (!key) return;
    const requestedKey = key;
    getMyPlacePage(accessToken, { ...(JSON.parse(requestedKey) as MyPlaceQuery), placeId }, null)
      .then((one) => {
        received(one.items);
        const requested = JSON.parse(requestedKey) as MyPlaceQuery;
        const ranked = requested.kind === "ALL";
        const near = requested.near ?? null;
        update(({ first, items, hasMore }) => {
          const rest = items.filter((item) => item.place.id !== placeId);
          const row = one.items[0];
          let next = rest;
          if (row) {
            const index = rest.findIndex((item) => comesBefore(row, item, ranked, near));
            if (index >= 0) next = [...rest.slice(0, index), row, ...rest.slice(index)];
            // 받아 둔 줄보다 뒤쪽이면 다음 묶음에서 오므로, 끝까지 받은 목록일 때만 맨 뒤에 붙입니다.
            else if (!hasMore) next = [...rest, row];
          }
          const meta = first
            ? {
                ...first,
                totalCount: one.totalCount,
                allCount: one.allCount,
                dayCounts: one.dayCounts,
                cuisines: one.cuisines,
                publicCount: one.publicCount,
                privateCount: one.privateCount,
              }
            : first;
          return { first: meta, items: next };
        });
      })
      .catch(() => {
        // 한 줄 고치기가 실패하면 다음에 목록을 열 때 맞춰집니다.
      });
  });

  return list;
}
