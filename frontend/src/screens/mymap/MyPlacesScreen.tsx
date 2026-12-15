import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceThumb from "../../components/PlaceThumb";
import SubScreen from "../../components/SubScreen";
import { EmptyState } from "../../components/ui";
import { useListPage } from "../../hooks/useListPage";
import { usePlacePager } from "../../hooks/usePlacePager";
import { eateryKeywordPager } from "../../services/kakao";
import { findKakaoPlace } from "../../services/places";
import { kakaoNeighborhood, placePhoto, type Place } from "../../models/place";
import { errorMessage } from "../../utils/errorMessage";
import { formatDistance, formatNumber, mainCategory } from "../../utils/format";
import { distanceMeters, kakaoPlaceCoordinates, type Coordinates } from "../../utils/geo";
import { prepareMapReturn } from "../../utils/mapCamera";
import { usePlaceContext } from "../discover/usePlaceContext";
import { useMyPlaceSources } from "../me/myPlaceCollection";
import { openKakaoPlace } from "../place/kakaoPlaceDetail";
import {
  categoryOf,
  knownPlaceOf,
  MY_PLACE_CATEGORY_LABELS,
  myLeadTaster,
  myMapPlaces,
  type MyPlaceCategory,
} from "./myMapModel";
import { placeQuote, placeRowMeta } from "../me/placeQuote";

const SEARCH_MIN_LENGTH = 2;

type Row = {
  key: string;
  name: string;
  place?: Place;
  /** 사진 없는 칸 아이콘을 고를 가게 분류 */
  category: string | null;
  meta: string;
  /** 맛다공 장소의 한 줄 추천(placeQuote). 없으면 빈 문자열 */
  quote: string;
  /** 가게 줄 아래 회색 알약("맛다공 기록 6건", "맛다공 기록 없음" — 기록할 곳의 "기록 없음"과 뜻이 달라 앞에 "맛다공") 또는 내 장소 갈래 이름표 */
  badge: { label: string; category?: MyPlaceCategory };
  onSelect: () => void;
};

/**
 * 내 지도 전체 장소(보드 06-04, 전체 화면 "장소 검색"): 회색 검색창 아래 가게 줄(사진 · 이름 · "분류 · 거리 · 동네" ·
 * "맛다공 기록 N건 / 맛다공 기록 없음" · 오른쪽 코랄 "선택")입니다. 검색어가 없으면 내 장소 전부(가볼 곳·다녀온 곳·내 기록)를,
 * 검색하면 카카오맵처럼 지역과 상관없이 음식점·카페를 20곳씩 보여 주고(끝에 닿으면 더 받음), 고르면 맛집 상세를 엽니다
 * (맛다공에 없는 가게는 카카오 가게 정보로). 내 지도의 "전체 장소 보기"와 발견 검색의 "맛객 기록 없는 가게도 찾아보기"가 엽니다.
 */
export default function MyPlacesScreen({
  device,
  mapKey,
  initialQuery = "",
  onOpenPlace,
  onMarkerGuide,
  onClose,
}: {
  device: Coordinates | null;
  /** 연 화면의 지도 자리 키("mymap"). 주면 카카오 가게 상세에서 돌아올 때 그 지도 자리를 되살립니다. 목록에서 연 발견은 주지 않습니다. */
  mapKey?: string;
  /** 열자마자 찾을 검색어(발견 검색어를 이어받음) */
  initialQuery?: string;
  onOpenPlace: (place: Place) => void;
  /** 막대 오른쪽 ⓘ(지도 마커 안내). 지도가 없는 곳(발견 검색)에서 열면 주지 않아 버튼을 숨깁니다. */
  onMarkerGuide?: () => void;
  onClose: () => void;
}) {
  const app = useAppData();
  const { photoFor } = app;
  // 나 탭 · 내 지도와 같은 재료입니다(별로였던 곳은 빠짐, me/myPlaceCollection).
  const sources = useMyPlaceSources();
  const entries = useMemo(() => myMapPlaces(sources), [sources]);
  const ctx = usePlaceContext(device);
  const [query, setQuery] = useState(initialQuery);
  const kakao = usePlacePager();
  // 지금 결과를 보여 주는 검색어입니다. null이면 검색 전(내 장소 목록)입니다. 빈 결과 제목도 입력 중인 글자 대신 이것을 씁니다.
  const [searchedWord, setSearchedWord] = useState<string | null>(null);
  const [error, setError] = useState("");
  // 카카오 검색 결과를 여는 요청 번호입니다. 맛다공에 있는지 묻는 동안 다른 곳을 누르면 마지막 것만 엽니다.
  const kakaoOpenRequest = useRef(0);
  const distance = (target: Coordinates) => (device ? formatDistance(distanceMeters(device, target)) : "");

  async function search(keyword: string) {
    if (keyword.length < SEARCH_MIN_LENGTH) {
      // 앞 검색 결과를 남겨 두면 새 검색어의 결과처럼 보이므로 내 장소 목록으로 돌립니다.
      kakao.clear();
      setSearchedWord(null);
      setError("가게 이름이나 지역을 두 글자 이상 입력해 주세요.");
      return;
    }
    setError("");
    try {
      // 늦게 온 앞 검색은 usePlacePager가 버립니다(null).
      const found = await kakao.start(() => eateryKeywordPager(keyword, device));
      if (found) setSearchedWord(keyword);
    } catch (cause) {
      kakao.clear();
      setSearchedWord(null);
      setError(errorMessage(cause, "가게를 찾지 못했어요. 잠시 후 다시 시도해 주세요."));
    }
  }

  // 발견에서 검색어를 넘겨받아 열었으면 바로 찾습니다(처음 한 번).
  const initialSearch = useRef(initialQuery.trim());
  useEffect(() => {
    if (initialSearch.current) void search(initialSearch.current);
    initialSearch.current = "";
  });

  function clear() {
    kakao.clear();
    setQuery("");
    setSearchedWord(null);
    setError("");
  }

  /**
   * 맛다공 목록에 없는 카카오 가게는 맛다공에 이미 있는지 서버에 먼저 묻고, 있으면 그 장소의 상세(다른 맛객 기록 · 하트 상태가
   * 맞는 상세)로, 없거나 확인하지 못하면 카카오 가게 상세(kakao:…)로 엽니다.
   */
  async function openKakaoResult(result: KakaoPlaceResult) {
    const requestId = ++kakaoOpenRequest.current;
    const found = await findKakaoPlace(app.accessToken, result.id).catch(() => null);
    if (requestId !== kakaoOpenRequest.current) return;
    if (found) {
      onOpenPlace(found);
      return;
    }
    // 카카오 가게는 내 장소가 아니라 돌아와도 고른 카드는 없고, 지도 자리만 되살아납니다.
    if (mapKey) prepareMapReturn(mapKey, result.id);
    openKakaoPlace(result);
  }

  const isSearchResult = searchedWord !== null;
  const isSearching = kakao.isLoading;

  const rows: Row[] = isSearchResult
    ? kakao.places.map((result) => {
        const known = knownPlaceOf(result, sources.knownPlaces);
        return {
          key: result.id,
          name: result.place_name,
          place: known,
          category: result.category_name,
          meta: [mainCategory(result.category_name), distance(kakaoPlaceCoordinates(result)), kakaoNeighborhood(result)]
            .filter(Boolean)
            .join(" · "),
          quote: known ? placeQuote(known) : "",
          badge: {
            label: known?.recordCount ? `맛다공 기록 ${formatNumber(known.recordCount)}건` : "맛다공 기록 없음",
          },
          onSelect: () => (known ? onOpenPlace(known) : void openKakaoResult(result)),
        };
      })
    : entries.map((entry) => {
        const { place } = entry;
        const category = categoryOf(entry);
        return {
          key: place.id,
          name: place.name,
          place,
          category: place.category,
          meta: placeRowMeta(place, device),
          quote: placeQuote(place),
          badge: { label: MY_PLACE_CATEGORY_LABELS[category], category },
          onSelect: () => onOpenPlace(place),
        };
      });

  // 내 장소는 받아 둔 목록을 20곳씩 그리고, 검색 결과는 카카오에서 20곳씩 이어 받습니다(usePlacePager).
  const page = useListPage(rows, searchedWord);
  const shownRows = isSearchResult ? rows : page.shown;

  return (
    <SubScreen
      title="장소 검색"
      onClose={onClose}
      className="r-my-places"
      // 보드 06-04처럼 목록 위에는 결과 수만 두고, 마커 안내는 막대 오른쪽 ⓘ 버튼으로 엽니다.
      right={
        onMarkerGuide && (
          <button type="button" className="r-icon-button" onClick={onMarkerGuide} aria-label="지도 마커 안내">
            <Icon name="info" />
          </button>
        )
      }
    >
      <form
        className="r-search-field"
        role="search"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void search(query.trim());
        }}
      >
        <Icon name="search" />
        <span className="visually-hidden">가게 검색</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="가게 이름이나 지역 (예: 연남동 파스타)"
          enterKeyHint="search"
        />
        {query && (
          <button type="button" className="r-search-field__clear" aria-label="검색어 지우기" onClick={clear}>
            <Icon name="close" />
          </button>
        )}
      </form>

      <p className="r-my-places__count">
        <span>
          {isSearching
            ? "찾는 중…"
            : isSearchResult
              ? `전체 장소 결과 ${rows.length}곳${kakao.hasMore ? " 이상" : ""}`
              : `내 장소 ${rows.length}곳`}
        </span>
      </p>
      {error && (
        <p className="r-error-box" role="alert">
          {error}
        </p>
      )}

      {rows.length ? (
        <>
          <ul className="r-my-places__list">
            {shownRows.map((row) => (
              <li key={row.key}>
                {row.place ? (
                  <PlaceThumb
                    place={row.place}
                    photo={placePhoto(row.place, myLeadTaster(row.place, ctx), photoFor(row.place.id))}
                    fallback="icon"
                    className="r-my-places__thumb"
                  />
                ) : (
                  <PlaceThumb fallback="icon" category={row.category} className="r-my-places__thumb" />
                )}
                <span className="r-my-places__copy">
                  <b>{row.name}</b>
                  <small className="r-list-meta">{row.meta}</small>
                  {/* 3줄 한마디(다른 장소 카드와 같은 한 줄 추천), 4줄 내 장소 이름표 · 오른쪽 아래 "선택" */}
                  {row.quote && <q>{row.quote}</q>}
                  <em className={row.badge.category ? `r-mymap-tag is-${row.badge.category}` : ""}>
                    {row.badge.label}
                  </em>
                </span>
                <button
                  type="button"
                  className="r-card-action r-card-action--primary r-my-places__pick"
                  onClick={row.onSelect}
                >
                  <Icon name="check" />
                  선택
                </button>
              </li>
            ))}
          </ul>
          {isSearchResult ? (
            <ListMore
              hasMore={kakao.hasMore}
              onMore={() => void kakao.loadMore()}
              itemCount={rows.length}
              isLoading={kakao.isLoadingMore}
            />
          ) : (
            <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
          )}
        </>
      ) : (
        !isSearching && (
          <EmptyState
            icon="pin"
            title={isSearchResult ? `‘${searchedWord}’에 맞는 가게가 없어요` : "아직 내 지도에 표시할 곳이 없어요"}
            message={
              isSearchResult
                ? "지역 이름을 함께 넣어 보세요."
                : "가고 싶은 가게를 찾아 하트를 누르면 가볼 곳으로 저장돼요. 다녀온 곳은 기록해 보세요."
            }
            action={isSearchResult ? { label: "검색어 지우기", onClick: clear } : undefined}
          />
        )
      )}
    </SubScreen>
  );
}
