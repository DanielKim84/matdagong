import type { ReactNode } from "react";
import type { ProviderMatch } from "../services/places";
import { kakaoRowMeta, placePhoto } from "../models/place";
import type { MyPlaceCategory } from "../models/myPlace";
import type { Coordinates } from "../utils/geo";
import Icon from "./Icon";
import ListMore from "./ListMore";
import PlaceThumb from "./PlaceThumb";
import SearchHighlight from "./SearchHighlight";

/**
 * 기록하기 1단계(보드 11-01)와 빠른 저장(12-04)이 함께 쓰는 카카오 가게 목록입니다. 위에 "지금 위치 1km 안 · 가까운순"처럼
 * 어떤 목록인지 한 줄로 알리고, 줄마다 사진 칸 · 이름(검색어 강조) · "분류 · 거리 · 동네", 고른 줄은 연한 코랄입니다.
 * 사진 칸: 카카오 장소 검색은 사진을 주지 않아, 맛다공에 이미 기록된 가게면 그 기록 사진(placePhoto)을, 아니면 분류 기호를 둡니다.
 * 목록 끝에 닿으면(또는 "더 보기"를 누르면) onLoadMore로 다음 묶음을 붙여, 근처 가게가 더 있다는 것을 보여 줍니다.
 * trailing은 줄 오른쪽에 붙일 표시(빠른 저장의 고르기 동그라미), groups는 이름 옆 내 장소 알약(가볼 곳 · 다녀온 곳), matches는
 * 맛다공에 있는 가게(사진 칸)입니다. 둘 다 부르는 쪽이 useKakaoPlaceGroups로 받아 넘깁니다(가게 순서도 같은 값으로 정하므로).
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
  isMoreFailed = false,
  onLoadMore,
  endNote,
  trailing,
  groups,
  matches,
  isVisitedLocked = false,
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
  /** 다음 묶음 받기가 실패했는지(usePlacePager.isMoreFailed). 더 보기 자리에 "다시 불러오기"를 둡니다. */
  isMoreFailed?: boolean;
  onLoadMore: () => void;
  /** 더 받을 가게가 없을 때 목록 아래에 남길 안내(없으면 비움) */
  endNote?: string;
  trailing?: ReactNode;
  /** 카카오 가게 id → 내 장소 갈래(useKakaoPlaceGroups). 주면 가볼 곳 · 다녀온 곳 알약을 이름 옆에 붙입니다. */
  groups?: Map<string, MyPlaceCategory>;
  /** 카카오 가게 id → 맛다공에 있는 그 가게(useKakaoPlaceGroups). 있으면 그 기록 사진을 사진 칸에 씁니다. */
  matches?: ReadonlyMap<string, ProviderMatch>;
  /**
   * 다녀온 곳(이미 빠른 저장했거나 기록을 지워 "기록할 곳"에 있는 가게)을 고를 수 없게 흐리게 두고 알약을 "이미 저장함"으로 바꿉니다
   * (빠른 저장: 골라도 서버가 "이미 저장된 가게"로 막으므로, 2026-12-29 사용자 결정). 기록하기 1단계는 그대로 고릅니다.
   */
  isVisitedLocked?: boolean;
}) {
  const photoOf = (result: KakaoPlaceResult) => {
    // 맛다공에 있는 가게면 사진을 씁니다(서버가 찾은 가게, 없으면 분류 기호).
    const known = matches?.get(result.id)?.place;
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
          const isLocked = isVisitedLocked && groups?.get(result.id) === "visited";
          return (
            <button
              type="button"
              role="radio"
              aria-checked={isOn}
              className={`r-record-result ${isOn ? "is-on" : ""} ${isLocked ? "is-locked" : ""}`}
              key={result.id}
              disabled={isLocked}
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
                    <em className="r-record-result__badge is-visited">{isLocked ? "이미 저장함" : "다녀온 곳"}</em>
                  )}
                </span>
                {/* 다른 목록 카드와 같은 "분류 첫 단계 · 거리 · 동네"(보드 11-01 "한식 · 350m · 연남동") */}
                <small className="r-list-meta">{kakaoRowMeta(result, location)}</small>
              </span>
              {!isLocked && trailing}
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
          isFailed={isMoreFailed}
          loadingLabel="가게를 더 불러오고 있어요…"
        />
      ) : (
        endNote && places.length > 0 && <p className="r-kakao-places__end">{endNote}</p>
      )}
    </div>
  );
}
