import type { ReactNode } from "react";
import { placePhoto, placeRowMeta, type PlaceSummary } from "../models/place";
import type { Coordinates } from "../utils/geo";
import ListMore from "./ListMore";
import PlaceCard from "./PlaceCard";
import PlaceQuote from "./PlaceQuote";
import PlaceTastersLine from "./PlaceTastersLine";
import SubscribedPhotoBadge from "./SubscribedPhotoBadge";

/** 서버에서 이어 받는 목록의 더 보기(hooks/useCursorList). 지도 아래 미리보기처럼 몇 곳만 보일 때는 넘기지 않습니다. */
export type MapListPaging = { hasMore: boolean; isLoadingMore: boolean; isMoreFailed: boolean; loadMore: () => void };

/**
 * 지도 아래 목록 판(components/MapListSheet)의 맛집 카드 목록입니다: 사진 · 이름 · 분류·거리 · 한마디 · 대표 맛객(PlaceCard 조합)과
 * 목록 끝 이어 받기(ListMore). 발견(screens/discover/DiscoverPlaceList)과 내 지도(screens/mymap/MyMapPlaceList)가 같은 모양을 쓰고,
 * 카드 오른쪽 칸(하트 · "내 기록" 이름표 등)만 trailingOf로 다르게 줍니다. 지도에서 고른 곳(focusedId)은 연한 코랄로 표시합니다.
 */
export default function MapPlaceCards({
  places,
  device,
  focusedId,
  paging,
  trailingOf,
  onOpen,
}: {
  places: PlaceSummary[];
  device: Coordinates | null;
  focusedId: string | null;
  paging?: MapListPaging;
  trailingOf: (place: PlaceSummary, index: number) => ReactNode;
  onOpen: (place: PlaceSummary) => void;
}) {
  return (
    <>
      <ul className="r-place-cards">
        {places.map((place, index) => (
          <li key={place.id} className={focusedId === place.id ? "is-focused" : ""}>
            <PlaceCard
              place={place}
              photo={placePhoto(place)}
              meta={placeRowMeta(place, device)}
              detail={<PlaceQuote place={place} />}
              status={<PlaceTastersLine place={place} />}
              photoBadge={<SubscribedPhotoBadge place={place} />}
              onOpen={() => onOpen(place)}
              trailing={trailingOf(place, index)}
            />
          </li>
        ))}
      </ul>
      {paging && (
        <ListMore
          hasMore={paging.hasMore}
          onMore={paging.loadMore}
          itemCount={places.length}
          isLoading={paging.isLoadingMore}
          isFailed={paging.isMoreFailed}
        />
      )}
    </>
  );
}
