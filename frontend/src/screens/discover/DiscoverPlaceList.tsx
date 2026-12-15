import { useMemo } from "react";
import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceCard from "../../components/PlaceCard";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import { EmptyState, Skeleton } from "../../components/ui";
import { useListPage } from "../../hooks/useListPage";
import { placePhoto, type Place } from "../../models/place";
import { leadTaster, placeSummary, type PlaceContext } from "./discoverModel";
import PlaceQuote from "./PlaceQuote";

/**
 * 발견 지도 카드 아래의 사진 목록입니다(보드 06-01). 지금 지도에 보이는 맛집을 사진 · 이름 · 분류·거리 · 대표 맛객 한마디로 보여 줍니다.
 * 맛객별 최신 기록은 피드에서 보고, 여기는 맛집 단위 목록에 집중합니다. 지도에서 고른 곳(focusedId)은 연한 코랄로 표시합니다.
 */
export default function DiscoverPlaceList({
  places,
  ctx,
  focusedId = null,
  onOpen,
}: {
  places: Place[];
  ctx: PlaceContext;
  focusedId?: string | null;
  onOpen: (place: Place) => void;
}) {
  const { myRecords, isLoading, photoFor, actions } = useAppData();
  // 발견은 내 기록을 빼고 그린 장소라(discoverModel.discoverPlaces) place.tasters로는 내 기록을 알 수 없어 내 기록 목록으로 봅니다.
  // 하트한 곳(가볼 곳)은 발견에서 빠지므로 여기 하트는 늘 빈 하트(저장하기)입니다.
  const myRecordIds = useMemo(() => new Set(myRecords.map((place) => place.id)), [myRecords]);
  // 지도를 옮기거나 조건을 바꿔 목록이 달라지면 처음 묶음부터 보여 줍니다.
  const page = useListPage(places, `${places.length}|${places[0]?.id ?? ""}`);

  return (
    <>
      {isLoading && !places.length ? (
        <Skeleton shape="row" count={3} label="맛집을 불러오는 중" className="r-discover-rows-skeleton" />
      ) : places.length ? (
        <>
          <ul className="r-place-cards">
            {page.shown.map((place) => {
              const lead = leadTaster(place, ctx);
              const hasMyRecord = myRecordIds.has(place.id);
              return (
                <li key={place.id} className={focusedId === place.id ? "is-focused" : ""}>
                  <PlaceCard
                    place={place}
                    photo={placePhoto(place, lead, photoFor(place.id))}
                    meta={placeSummary(place, ctx)}
                    detail={<PlaceQuote taster={lead} />}
                    status={<PlaceTastersLine place={place} lead={lead} />}
                    onOpen={() => onOpen(place)}
                    trailing={
                      hasMyRecord ? (
                        <span className="r-tag r-mymap-tag is-record r-discover-row__mine">내 기록</span>
                      ) : (
                        <button
                          type="button"
                          className="r-discover-row__save"
                          aria-label={`${place.name} 가볼 곳에 저장`}
                          onClick={() => void actions.chooseLike(place.id)}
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
          <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
        </>
      ) : (
        <EmptyState icon="map" title="이 지역에는 맛집이 없어요" message="지도를 옮겨 다른 지역을 둘러보세요." />
      )}
    </>
  );
}
