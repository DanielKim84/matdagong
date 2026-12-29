import { useAppData } from "../../app/AppData";
import { useMyRecordIds } from "../../app/useMyRecordIds";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceCard from "../../components/PlaceCard";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import SubscribedPhotoBadge from "../../components/SubscribedPhotoBadge";
import { EmptyState, Skeleton } from "../../components/ui";
import { placePhoto, placeRowMeta, type PlaceSummary } from "../../models/place";
import type { Coordinates } from "../../utils/geo";
import PlaceQuote from "./PlaceQuote";

/** 서버에서 이어 받는 목록의 더 보기(useDiscoverList). 지도 아래 미리보기처럼 몇 곳만 보일 때는 넘기지 않습니다. */
type ListPaging = { hasMore: boolean; isLoadingMore: boolean; loadMore: () => void };

/**
 * 발견 지도 카드 아래의 사진 목록입니다(보드 06-01). 지금 지도에 보이는 맛집을 사진 · 이름 · 분류·거리 · 대표 맛객 한마디로 보여 줍니다.
 * 맛객별 최신 기록은 피드에서 보고, 여기는 맛집 단위 목록에 집중합니다. 지도에서 고른 곳(focusedId)은 연한 코랄로 표시합니다.
 * 순서·대표 맛객은 서버가 정해 보낸 그대로이고(장소 모듈 PlaceDiscoverService), paging을 주면 목록 끝에서 다음 20곳을 이어 받습니다.
 */
export default function DiscoverPlaceList({
  places,
  device,
  isLoading,
  paging,
  focusedId = null,
  onOpen,
}: {
  places: PlaceSummary[];
  device: Coordinates | null;
  /** 첫 묶음을 받는 중(받은 곳이 없으면 뼈대를 보여 줌) */
  isLoading: boolean;
  paging?: ListPaging;
  focusedId?: string | null;
  onOpen: (place: PlaceSummary) => void;
}) {
  const { actions } = useAppData();
  // 발견 목록은 다른 맛객 기록만 담아 오므로(내 기록은 mine에 없음) 내 기록 목록으로 "내 기록"을 알아봅니다.
  // 하트한 곳(가볼 곳)은 서버가 발견에서 빼므로 여기 하트는 늘 빈 하트(저장하기)입니다.
  const myRecordIds = useMyRecordIds();

  return (
    <>
      {isLoading && !places.length ? (
        <Skeleton shape="row" count={3} label="맛집을 불러오고 있어요…" className="r-discover-rows-skeleton" />
      ) : places.length ? (
        <>
          <ul className="r-place-cards">
            {places.map((place) => {
              const hasMyRecord = myRecordIds.has(place.id);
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
                      hasMyRecord ? (
                        <span className="r-tag r-mymap-tag is-record r-discover-row__mine">내 기록</span>
                      ) : (
                        <button
                          type="button"
                          className="r-discover-row__save"
                          aria-label={`${place.name} 가볼 곳에 저장`}
                          onClick={() => void actions.chooseLike(place.id, place)}
                        >
                          <Icon name="heart" />
                        </button>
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
              itemCount={places.length}
              isLoading={paging.isLoadingMore}
            />
          )}
        </>
      ) : (
        <EmptyState icon="map" title="이 지역에는 맛집이 없어요" message="지도를 옮겨 다른 지역을 둘러보세요." />
      )}
    </>
  );
}
