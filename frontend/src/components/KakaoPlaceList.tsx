import type { ReactNode } from "react";
import { useAppData } from "../app/AppData";
import { isSameKakaoPlace, kakaoNeighborhood, placePhoto } from "../models/place";
import { formatDistance, mainCategory } from "../utils/format";
import { distanceMeters, kakaoPlaceCoordinates, type Coordinates } from "../utils/geo";
import type { MyPlaceCategory } from "../screens/mymap/myMapModel";
import Icon from "./Icon";
import PlaceThumb from "./PlaceThumb";
import ListMore from "./ListMore";
import SearchHighlight from "./SearchHighlight";

/**
 * 기록하기 1단계(보드 11-01)와 빠른 저장(12-04)이 함께 쓰는 카카오 가게 목록입니다. 위에 "지금 위치 1km 안 · 가까운 순"처럼
 * 어떤 목록인지 한 줄로 알리고, 줄마다 사진 칸 · 이름(검색어 강조) · "분류 · 거리 · 동네", 고른 줄은 연한 코랄입니다.
 * 사진 칸: 카카오 장소 검색은 사진을 주지 않아, 맛다공에 이미 기록된 가게면 그 기록 사진(placePhoto)을, 아니면 분류 기호를 둡니다.
 * 목록 끝에 닿으면(또는 "더 보기"를 누르면) onLoadMore로 다음 묶음을 붙여, 근처 가게가 더 있다는 것을 보여 줍니다.
 * trailing은 줄 오른쪽에 붙일 표시(빠른 저장의 고르기 동그라미), groups는 이름 옆 내 장소 알약(가볼 곳 · 다녀온 곳)입니다.
 * 기록하기 1단계 "빠른 저장한 곳 이어서 쓰기" 펼친 목록도 같은 카드로 그립니다(caption 없이, 모두 "다녀온 곳", 2026-12-16).
 */
export default function KakaoPlaceList({
  label,
  caption,
  places,
  selectedId,
  onSelect,
  location,
  query = "",
  hasMore,
  isLoadingMore,
  onLoadMore,
  endNote,
  trailing,
  groups,
}: {
  label: string;
  /** 목록 위 한 줄 안내. 없으면 줄을 두지 않습니다(빠른 저장 이어 쓰기). */
  caption?: string;
  places: KakaoPlaceResult[];
  selectedId: string | null;
  onSelect: (place: KakaoPlaceResult) => void;
  location: Coordinates | null;
  query?: string;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  /** 더 받을 가게가 없을 때 목록 아래에 남길 안내(없으면 비움) */
  endNote?: string;
  trailing?: ReactNode;
  /** 카카오 가게 id → 내 장소 갈래(useKakaoPlaceGroups). 주면 가볼 곳 · 다녀온 곳 알약을 이름 옆에 붙입니다. */
  groups?: Map<string, MyPlaceCategory>;
}) {
  const app = useAppData();

  const photoOf = (result: KakaoPlaceResult) => {
    // 맛다공에 있는 가게면 사진을 씁니다. 내가 표시한 곳과 발견에서 받은 곳만 알고, 모르는 가게는 기본 사진입니다.
    const known = [...app.markedPlaces, ...app.places].find((place) => isSameKakaoPlace(place, result.id));
    return known ? placePhoto(known) : undefined;
  };

  return (
    <div className="r-kakao-places">
      {caption && (
        <p className="r-kakao-places__caption">
          <Icon name="locate" />
          {caption}
        </p>
      )}
      <div className="r-record-results" role="radiogroup" aria-label={label}>
        {places.map((result) => {
          const isOn = selectedId === result.id;
          const photo = photoOf(result);
          return (
            <button
              type="button"
              role="radio"
              aria-checked={isOn}
              className={`r-record-result ${isOn ? "is-on" : ""}`}
              key={result.id}
              onClick={() => onSelect(result)}
            >
              <span className="r-record-result__thumb" aria-hidden="true">
                {photo ? (
                  <img src={photo} alt="" loading="lazy" decoding="async" />
                ) : (
                  // 다른 목록 카드와 같은 사진 없는 칸(PlaceThumb icon)
                  <PlaceThumb fallback="icon" category={result.category_name} />
                )}
              </span>
              <span className="r-record-result__copy">
                <span className="r-record-result__name">
                  <b>
                    <SearchHighlight text={result.place_name} query={query} />
                  </b>
                  {groups?.get(result.id) === "wish" && <em className="r-record-result__badge is-wish">가볼 곳</em>}
                  {groups?.get(result.id) === "visited" && (
                    <em className="r-record-result__badge is-visited">다녀온 곳</em>
                  )}
                </span>
                <small className="r-list-meta">
                  {[
                    // 다른 목록 카드와 같은 "분류 첫 단계 · 거리 · 동네"(보드 11-01 "한식 · 350m · 연남동")
                    mainCategory(result.category_name),
                    location ? formatDistance(distanceMeters(location, kakaoPlaceCoordinates(result))) : "",
                    kakaoNeighborhood(result),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {trailing}
            </button>
          );
        })}
      </div>
      {hasMore ? (
        <ListMore
          hasMore
          onMore={onLoadMore}
          itemCount={places.length}
          isLoading={isLoadingMore}
          loadingLabel="가게를 더 불러오고 있어요…"
        />
      ) : (
        endNote && places.length > 0 && <p className="r-kakao-places__end">{endNote}</p>
      )}
    </div>
  );
}
