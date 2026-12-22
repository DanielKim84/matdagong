import Icon from "../../components/Icon";
import SubScreen from "../../components/SubScreen";
import type { PlaceSummary } from "../../models/place";
import type { Coordinates } from "../../utils/geo";
import DiscoverPlaceList from "./DiscoverPlaceList";
import SortToggle from "./SortToggle";
import type { SortOrder } from "./discoverModel";

/**
 * 지도 목록 펼침(보드 06-02, 전체 화면): "지도에 보이는 곳" 제목, 추천순 | 가까운 순, "지도의 이 지역(연남동) 기록 N곳" 줄과
 * 마커 안내, 지금 지도에 보이는 맛집 사진 목록입니다. 줄을 누르면 바로 맛집 상세로 갑니다. 발견 지도 아래 목록과 같은 서버 목록
 * (useDiscoverList)을 이어 받으므로, 수는 서버가 센 전체 수이고 목록 끝에서 다음 20곳을 더 받습니다.
 */
export default function MapListScreen({
  places,
  totalCount,
  isLoading,
  paging,
  device,
  region,
  sort,
  canSortByDistance,
  onSortChange,
  onOpen,
  onMarkerGuide,
  onClose,
}: {
  places: PlaceSummary[];
  /** 지금 지도에 보이는 조건에 맞는 곳 전체 수(서버 totalCount) */
  totalCount: number;
  isLoading: boolean;
  paging: { hasMore: boolean; isLoadingMore: boolean; loadMore: () => void };
  device: Coordinates | null;
  /** 지금 지도 가운데 동네 이름(모르면 빈 문자열) */
  region: string;
  sort: SortOrder;
  canSortByDistance: boolean;
  onSortChange: (sort: SortOrder) => void;
  onOpen: (place: PlaceSummary) => void;
  onMarkerGuide: () => void;
  onClose: () => void;
}) {
  return (
    <SubScreen
      title="지도에 보이는 곳"
      onClose={onClose}
      className="r-map-list"
      // 보드 06-02는 막대 오른쪽이 비어 있어, 마커 안내(05-04)는 눈에 띄지 않는 ⓘ 버튼 하나로만 둡니다.
      right={
        <button type="button" className="r-icon-button" onClick={onMarkerGuide} aria-label="지도 마커 안내">
          <Icon name="info" />
        </button>
      }
    >
      <SortToggle sort={sort} canSortByDistance={canSortByDistance} onSortChange={onSortChange} />
      <p className="r-map-list__count">
        <Icon name="pin" filled />
        <span>
          지도의 이 지역{region ? `(${region})` : ""} 기록 {totalCount}곳
        </span>
      </p>
      <DiscoverPlaceList places={places} device={device} isLoading={isLoading} paging={paging} onOpen={onOpen} />
    </SubScreen>
  );
}
