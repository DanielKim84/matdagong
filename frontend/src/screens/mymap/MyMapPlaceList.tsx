import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import MapPlaceCards, { type MapListPaging } from "../../components/MapPlaceCards";
import { Skeleton } from "../../components/ui";
import type { MyPlaceItem } from "../../services/places";
import { MY_PLACE_CATEGORY_LABELS, categoryOfServer } from "../../models/myPlace";
import type { PlaceSummary } from "../../models/place";
import type { Coordinates } from "../../utils/geo";

/**
 * 내 지도 아래 목록 판의 내 장소 카드 목록입니다(발견 목록과 같은 카드 components/MapPlaceCards, 2026-12-24 목록 판 되살림).
 * 가볼 곳은 오른쪽 하트로 바로 풀 수 있고(하트를 풀 때 고르는 시트가 열림), 다녀온 곳·내 기록은 하트 대신 같은 색 이름표를
 * 둡니다(마커·수 칸과 같은 색: 다녀온 곳 --visited-*, 내 기록 --shared-*). paging을 주면(판을 올렸을 때) 목록 끝에서 다음 20곳을
 * 이어 받습니다.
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
  paging?: MapListPaging;
  onOpen: (place: PlaceSummary) => void;
}) {
  const { actions } = useAppData();
  if (!items.length)
    return isLoading ? (
      <Skeleton shape="row" count={3} label="내 장소를 불러오고 있어요…" className="r-discover-rows-skeleton" />
    ) : null;
  return (
    <MapPlaceCards
      places={items.map((item) => item.place)}
      device={device}
      focusedId={focusedId}
      paging={paging}
      onOpen={onOpen}
      trailingOf={(place, index) => {
        const category = categoryOfServer(items[index].category ?? "WISH");
        return category === "wish" ? (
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
        );
      }}
    />
  );
}
