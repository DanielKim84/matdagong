import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceCard from "../../components/PlaceCard";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import SubscribedPhotoBadge from "../../components/SubscribedPhotoBadge";
import { Skeleton } from "../../components/ui";
import { placePhoto, placeRowMeta, type PlaceSummary } from "../../models/place";
import type { MyPlaceItem } from "../../services/places";
import type { Coordinates } from "../../utils/geo";
import PlaceQuote from "../discover/PlaceQuote";
import { MY_PLACE_CATEGORY_LABELS, categoryOfServer } from "./myMapModel";

/**
 * 내 지도 아래 목록 판의 내 장소 카드 목록입니다(발견 목록 DiscoverPlaceList와 같은 PlaceCard·한마디, 2026-12-24 목록 판 되살림).
 * 지도에서 고른 곳(focusedId)은 연한 코랄로 표시합니다. 가볼 곳은 오른쪽 하트로 바로 풀 수 있고(하트를 풀 때 고르는 시트가 열림),
 * 다녀온 곳·내 기록은 하트 대신 같은 색 이름표를 둡니다(마커·수 칸과 같은 색: 다녀온 곳 --visited-*, 내 기록 --shared-*).
 * paging을 주면(판을 올렸을 때) 목록 끝에서 다음 20곳을 이어 받습니다.
 */
export default function MyMapPlaceList({
  items,
  focusedId,
  device,
  isLoading,
  paging,
  onOpen,
}: {
  items: MyPlaceItem[];
  focusedId: string | null;
  device: Coordinates | null;
  /** 첫 묶음을 받는 중(보여 줄 곳이 없으면 뼈대를 보여 줌) */
  isLoading: boolean;
  paging?: { hasMore: boolean; isLoadingMore: boolean; loadMore: () => void };
  onOpen: (place: PlaceSummary) => void;
}) {
  const { actions } = useAppData();
  if (!items.length)
    return isLoading ? (
      <Skeleton shape="row" count={3} label="내 장소를 불러오고 있어요…" className="r-discover-rows-skeleton" />
    ) : null;
  return (
    <>
      <ul className="r-place-cards">
        {items.map(({ place, category: serverCategory }) => {
          const category = categoryOfServer(serverCategory ?? "WISH");
          return (
            <li key={place.id} className={focusedId === place.id ? "is-focused" : ""}>
              <PlaceCard
                place={place}
                photo={placePhoto(place)}
                meta={placeRowMeta(place, device)}
                detail={<PlaceQuote place={place} />}
                status={<PlaceTastersLine place={place} />}
                photoBadge={<SubscribedPhotoBadge place={place} />}
                onOpen={() => onOpen(place)}
                trailing={
                  category === "wish" ? (
                    <button
                      type="button"
                      className="r-discover-row__save is-on"
                      aria-pressed="true"
                      aria-label={`${place.name} 하트 풀기`}
                      onClick={() => void actions.chooseLike(place.id)}
                    >
                      <Icon name="heart" filled />
                    </button>
                  ) : (
                    <span className={`r-tag r-mymap-tag is-${category} r-discover-row__mine`}>
                      {MY_PLACE_CATEGORY_LABELS[category]}
                    </span>
                  )
                }
              />
            </li>
          );
        })}
      </ul>
      {paging && (
        <ListMore
          hasMore={paging.hasMore}
          onMore={paging.loadMore}
          itemCount={items.length}
          isLoading={paging.isLoadingMore}
        />
      )}
    </>
  );
}
