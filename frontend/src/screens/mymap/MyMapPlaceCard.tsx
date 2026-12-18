import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import PlaceCard from "../../components/PlaceCard";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import { placePhoto, placeRowMeta, type Place } from "../../models/place";
import type { PlaceContext } from "../discover/discoverModel";
import PlaceQuote from "../discover/PlaceQuote";
import { MY_PLACE_CATEGORY_LABELS, myLeadTaster, type MyPlaceCategory } from "./myMapModel";

/**
 * 내 지도에서 마커를 고르면 지도 아래에 보이는 그 장소 카드입니다(발견 목록과 같은 PlaceCard·한마디).
 * 가볼 곳은 오른쪽 하트로 바로 풀 수 있고(하트를 풀 때 고르는 시트가 열림), 다녀온 곳·내 기록은 하트 대신 같은 색 이름표를 붙입니다
 * (마커·아래 수와 같은 색: 다녀온 곳 --visited-*, 내 기록 --shared-*).
 */
export default function MyMapPlaceCard({
  place,
  category,
  ctx,
  onOpen,
}: {
  place: Place;
  category: MyPlaceCategory;
  ctx: PlaceContext;
  onOpen: (place: Place) => void;
}) {
  const { photoFor, actions } = useAppData();
  const lead = myLeadTaster(place, ctx);
  return (
    <ul className="r-place-cards">
      <li className="is-focused">
        <PlaceCard
          place={place}
          photo={placePhoto(place, lead, photoFor(place.id))}
          meta={placeRowMeta(place, ctx.device)}
          detail={<PlaceQuote taster={lead} />}
          status={<PlaceTastersLine place={place} lead={lead} />}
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
    </ul>
  );
}
