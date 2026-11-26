import { useEffect, useRef, type ReactNode } from "react";
import { useAppData } from "../app/AppData";
import { isSameKakaoPlace, placeNeighborhood, placePhoto } from "../models/place";
import { formatDistance, shortCategory } from "../utils/format";
import { distanceMeters, kakaoPlaceAddress, kakaoPlaceCoordinates, type Coordinates } from "../utils/geo";
import Icon from "./Icon";
import SearchHighlight from "./SearchHighlight";

/**
 * 기록하기 1단계(보드 11-01)와 빠른 저장(12-04)이 함께 쓰는 카카오 가게 목록입니다. 위에 "지금 위치 1km 안 · 가까운 순"처럼
 * 어떤 목록인지 한 줄로 알리고, 줄마다 사진 칸 · 이름(검색어 강조) · "분류 · 거리 · 동네", 고른 줄은 연한 코랄입니다.
 * 사진 칸: 카카오 장소 검색은 사진을 주지 않아, 맛다공에 이미 기록된 가게면 그 기록 사진(placePhoto)을, 아니면 분류 기호를 둡니다.
 * 목록 끝에 닿으면(또는 "가게 더 보기"를 누르면) onLoadMore로 다음 묶음을 붙여, 근처 가게가 더 있다는 것을 보여 줍니다.
 * trailing은 줄 오른쪽에 붙일 표시(빠른 저장의 고르기 동그라미)입니다.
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
}: {
  label: string;
  caption: string;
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
}) {
  const app = useAppData();
  const end = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef(onLoadMore);
  loadMoreRef.current = onLoadMore;

  // 목록 끝 표시가 화면에 들어오면 다음 묶음을 받습니다(스크롤하는 시트·화면 안에서도 보이는 영역 기준으로 잡힘).
  useEffect(() => {
    const target = end.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMoreRef.current();
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, places.length]);

  const photoOf = (result: KakaoPlaceResult) => {
    const known = app.places.find((place) => isSameKakaoPlace(place, result.id));
    return known ? placePhoto(known) : undefined;
  };

  return (
    <div className="r-kakao-places">
      <p className="r-kakao-places__caption">
        <Icon name="locate" />
        {caption}
      </p>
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
                  <Icon name={/카페|디저트|베이커리/.test(result.category_name) ? "coffee" : "fork"} />
                )}
              </span>
              <span className="r-record-result__copy">
                <b>
                  <SearchHighlight text={result.place_name} query={query} />
                </b>
                <small>
                  {[
                    shortCategory(result.category_name),
                    location ? formatDistance(distanceMeters(location, kakaoPlaceCoordinates(result))) : "",
                    placeNeighborhood({ address: kakaoPlaceAddress(result), lotAddress: null }),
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
        <div ref={end} className="r-kakao-places__more">
          <button type="button" className="r-text-button" disabled={isLoadingMore} onClick={onLoadMore}>
            {isLoadingMore ? "가게를 더 불러오고 있어요…" : "가게 더 보기"}
          </button>
        </div>
      ) : (
        endNote && places.length > 0 && <p className="r-kakao-places__end">{endNote}</p>
      )}
    </div>
  );
}
