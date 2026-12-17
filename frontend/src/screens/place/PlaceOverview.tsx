import Icon, { type IconName } from "../../components/Icon";
import { placeNeighborhood, type Place } from "../../models/place";
import { formatDistance, mainCategory } from "../../utils/format";

/**
 * 이름 아래 붙이는 나와의 관계 뱃지입니다. 내 지도의 세 갈래(가볼 곳 · 다녀온 곳 · 내 기록)와 별로였던 곳을 앱 뱃지 색 표대로
 * 보여 주고, 내 기록은 공개 범위(공개 기록 · 나만 보기)로 풀어 씁니다.
 */
type PlaceStatus = "visited" | "public" | "private" | "wish" | "disliked";

const STATUS_LOOKS: Record<PlaceStatus, { label: string; icon?: IconName }> = {
  visited: { label: "다녀온 곳" },
  public: { label: "공개 기록", icon: "globe" },
  private: { label: "나만 보기", icon: "lock" },
  wish: { label: "가볼 곳" },
  disliked: { label: "별로였어요" },
};

/**
 * 붙일 뱃지 하나입니다(한 장소는 목록에서도 한 곳에만 있어 뱃지도 하나). 내 기록이 있으면 공개 기록 또는 나만 보기, 별로였던 곳은
 * 별로였어요, 기록 없이 다녀온 곳은 다녀온 곳, 아직 안 가 본 하트한 곳은 가볼 곳입니다.
 */
export function placeStatuses(state: {
  hasOwnRecord: boolean;
  isOwnPrivate: boolean;
  isDisliked: boolean;
  isVisited: boolean;
  isLiked: boolean;
}): PlaceStatus[] {
  if (state.hasOwnRecord) return [state.isOwnPrivate ? "private" : "public"];
  if (state.isDisliked) return ["disliked"];
  if (state.isVisited) return ["visited"];
  return state.isLiked ? ["wish"] : [];
}

/**
 * 맛집 이름과 "분류 · 거리 · 동네" 한 줄, 나와의 관계 뱃지(statuses, placeStatuses로 만듦)입니다(보드 09-01).
 * 관리자가 폐업으로 표시한 가게는 뱃지 앞에 "폐업한 가게예요"를 붙입니다(Place.closed).
 * 거리는 위치 권한이 있을 때만 보입니다. 주소·전화는 아래 "위치"(PlaceInfo)에, 길찾기는 고정 버튼 줄에, 하트는 위쪽 바에 둡니다.
 */
export default function PlaceOverview({
  place,
  distance,
  statuses,
}: {
  place: Place;
  /** 내 위치에서 가게까지 거리(m). 모르면 null입니다. */
  distance: number | null;
  statuses: PlaceStatus[];
}) {
  const meta = [mainCategory(place.category), formatDistance(distance), placeNeighborhood(place)].filter(Boolean);

  return (
    <header className="r-place-title">
      <h1 className="r-display">{place.name}</h1>
      {meta.length > 0 && <p className="r-place-title__meta">{meta.join(" · ")}</p>}
      {(statuses.length > 0 || place.closed) && (
        <div className="r-place-pills">
          {place.closed && <span className="r-place-pill is-closed">폐업한 가게예요</span>}
          {statuses.map((status) => (
            <span key={status} className={`r-place-pill is-${status}`}>
              {STATUS_LOOKS[status].icon && <Icon name={STATUS_LOOKS[status].icon} />}
              {STATUS_LOOKS[status].label}
            </span>
          ))}
        </div>
      )}
    </header>
  );
}
