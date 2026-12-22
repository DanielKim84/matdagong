import { useState, type FormEvent } from "react";
import { RETRY_LATER_MESSAGE } from "../../app/AppData";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceSearchList, { kakaoResultRow, type PlaceSearchRow } from "../../components/PlaceSearchList";
import SubScreen from "../../components/SubScreen";
import { EmptyState } from "../../components/ui";
import { useKakaoResultOpener } from "../../hooks/useKakaoResultOpener";
import { usePlacePager } from "../../hooks/usePlacePager";
import { eateryKeywordPager } from "../../services/kakao";
import type { MyPlaceQuery } from "../../services/places";
import { placeRowMeta } from "../../models/place";
import { errorMessage, retryLaterMessage } from "../../utils/errorMessage";
import type { Coordinates } from "../../utils/geo";
import { useKakaoMatches } from "../me/myPlaceCollection";
import { placeQuote } from "../me/placeQuote";
import { useMyPlaceList } from "../me/useMyPlaceList";
import { categoryOfServer, MY_PLACE_CATEGORY_LABELS } from "./myMapModel";

const SEARCH_MIN_LENGTH = 2;
/** 내 장소 전부(내 기록 → 다녀온 곳 → 가볼 곳 순, 별로였던 곳은 빠짐)입니다. */
const ALL_QUERY: MyPlaceQuery = { kind: "ALL" };

/**
 * 내 지도 전체 장소(보드 06-04, 전체 화면 "장소 검색"): 회색 검색창 아래 가게 줄(사진 · 이름 · "분류 · 거리 · 동네" ·
 * "맛다공 기록 N건 / 맛다공 기록 없음" · 오른쪽 코랄 "선택")입니다. 검색어가 없으면 내 장소 전부(가볼 곳·다녀온 곳·내 기록)를,
 * 검색하면 카카오맵처럼 지역과 상관없이 음식점·카페를 20곳씩 보여 주고(끝에 닿으면 더 받음), 고르면 맛집 상세를 엽니다
 * (맛다공에 없는 가게는 카카오 가게 정보로). 내 장소는 서버가 20곳씩 나눠 주고(MyPlaceService.list ALL), 검색 결과의 맛다공 기록 수는
 * 받은 가게만 서버에 묻습니다(MyPlaceService.lookup). 내 지도의 "전체 장소 보기"가 엽니다. 줄 모양과 카카오 가게 열기는 발견 검색 끝의
 * "맛객 기록 없는 가게"(DiscoverStoreResults)와 같이 씁니다(components/PlaceSearchList).
 */
export default function MyPlacesScreen({
  device,
  mapKey,
  onOpenPlace,
  onMarkerGuide,
  onClose,
}: {
  device: Coordinates | null;
  /** 연 화면의 지도 자리 키("mymap"). 카카오 가게 상세에서 돌아올 때 그 지도 자리를 되살립니다. */
  mapKey: string;
  onOpenPlace: (place: { id: string }) => void;
  /** 막대 오른쪽 ⓘ(지도 마커 안내) */
  onMarkerGuide: () => void;
  onClose: () => void;
}) {
  // 나 탭 · 내 지도와 같은 서버 갈래입니다.
  const mine = useMyPlaceList(ALL_QUERY);
  const [query, setQuery] = useState("");
  const kakao = usePlacePager();
  const matches = useKakaoMatches(kakao.places.map((result) => result.id));
  // 지금 결과를 보여 주는 검색어입니다. null이면 검색 전(내 장소 목록)입니다. 빈 결과 제목도 입력 중인 글자 대신 이것을 씁니다.
  const [searchedWord, setSearchedWord] = useState<string | null>(null);
  const [error, setError] = useState("");
  const openKakaoResult = useKakaoResultOpener(onOpenPlace, mapKey);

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
      setError(errorMessage(cause, retryLaterMessage("가게를 찾지 못했어요.")));
    }
  }

  function clear() {
    kakao.clear();
    setQuery("");
    setSearchedWord(null);
    setError("");
  }

  const isSearchResult = searchedWord !== null;
  const isSearching = kakao.isLoading;

  const rows: PlaceSearchRow[] = isSearchResult
    ? kakao.places.map((result) => {
        const known = matches.get(result.id)?.place;
        return kakaoResultRow(result, known, device, () => void openKakaoResult(result, known));
      })
    : mine.items.map((item) => {
        const { place } = item;
        // ALL 목록 줄은 늘 세 갈래 중 하나입니다.
        const category = categoryOfServer(item.category ?? "WISH");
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

  // 내 장소는 서버에서, 검색 결과는 카카오에서 20곳씩 이어 받습니다(useMyPlaceList · usePlacePager).
  const isMineLoading = !isSearchResult && mine.status === "loading";
  const isMineFailed = !isSearchResult && mine.status === "failed" && !rows.length;

  return (
    <SubScreen
      title="장소 검색"
      onClose={onClose}
      className="r-my-places"
      // 보드 06-04처럼 목록 위에는 결과 수만 두고, 마커 안내는 막대 오른쪽 ⓘ 버튼으로 엽니다.
      right={
        <button type="button" className="r-icon-button" onClick={onMarkerGuide} aria-label="지도 마커 안내">
          <Icon name="info" />
        </button>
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
          {isSearching || isMineLoading
            ? "찾고 있어요…"
            : isSearchResult
              ? `전체 장소 결과 ${rows.length}곳${kakao.hasMore ? " 이상" : ""}`
              : `내 장소 ${mine.first?.totalCount ?? rows.length}곳`}
        </span>
      </p>
      {error && (
        <p className="r-error-box" role="alert">
          {error}
        </p>
      )}
      {isMineFailed && (
        <EmptyState
          tone="error"
          title="내 장소를 불러오지 못했어요"
          message={RETRY_LATER_MESSAGE}
          action={{ label: "다시 불러오기", onClick: mine.retry }}
        />
      )}

      {rows.length ? (
        <>
          <PlaceSearchList rows={rows} />
          {isSearchResult ? (
            <ListMore
              hasMore={kakao.hasMore}
              onMore={() => void kakao.loadMore()}
              itemCount={rows.length}
              isLoading={kakao.isLoadingMore}
            />
          ) : (
            <ListMore
              hasMore={mine.hasMore}
              onMore={mine.loadMore}
              itemCount={rows.length}
              isLoading={mine.isLoadingMore}
            />
          )}
        </>
      ) : (
        !isSearching &&
        !isMineLoading &&
        !isMineFailed && (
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
