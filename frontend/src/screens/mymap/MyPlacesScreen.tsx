import { useEffect, useRef, useState } from "react";
import { RETRY_LATER_MESSAGE } from "../../app/AppData";
import ListMore from "../../components/ListMore";
import PlaceSearchList, { kakaoResultRow, type PlaceSearchRow } from "../../components/PlaceSearchList";
import RetryNote from "../../components/RetryNote";
import SearchField from "../../components/SearchField";
import SubScreen from "../../components/SubScreen";
import { EmptyState } from "../../components/ui";
import { useKeptState } from "../../hooks/useKeptState";
import { useKakaoResultOpener } from "../../hooks/useKakaoResultOpener";
import { usePlacePager } from "../../hooks/usePlacePager";
import { useKakaoMatches } from "../../hooks/useKakaoMatches";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import { eateryKeywordPager } from "../../services/kakao";
import type { MyPlaceQuery } from "../../services/places";
import { placeRowMeta } from "../../models/place";
import { placeQuote } from "../../models/recordReason";
import {
  categoryOfServer,
  MY_PLACE_CATEGORY_LABELS,
  MY_PLACES_EMPTY_TITLE,
  MY_PLACES_LOAD_FAILED_TITLE,
} from "../../models/myPlace";
import { errorMessage } from "../../utils/errorMessage";
import type { Coordinates } from "../../utils/geo";

const SEARCH_MIN_LENGTH = 2;
/** 내 장소 전부(내 기록 → 다녀온 곳 → 가볼 곳 순, 별로였던 곳은 빠짐)입니다. */
const ALL_QUERY: MyPlaceQuery = { kind: "ALL" };

/**
 * 내 지도 전체 장소(보드 06-04, 전체 화면 "장소 검색"): 회색 검색창 아래 가게 줄(사진 · 이름 · "분류 · 거리 · 동네" ·
 * "맛다공 기록 N건 / 맛다공 기록 없음" · 오른쪽 코랄 "선택")입니다. 검색어가 없으면 내 장소 전부(가볼 곳·다녀온 곳·내 기록)를,
 * 검색하면 카카오맵처럼 지역과 상관없이 음식점·카페를 20곳씩 보여 주고(끝에 닿으면 더 받음), 고르면 맛집 상세를 엽니다
 * (맛다공에 없는 가게는 카카오 가게 정보로). 내 장소는 서버가 20곳씩 나눠 주고(MyPlaceService.list ALL), 검색 결과의 맛다공 기록 수는
 * 받은 가게만 서버에 묻습니다(MyPlaceService.lookup). 내 지도 목록 판 머리의 "장소 검색(보드의 전체 장소 보기)"가 엽니다. 줄 모양과 카카오 가게 열기는 발견 검색 끝의
 * "맛객 기록 없는 가게"(DiscoverStoreResults)와 같이 씁니다(components/PlaceSearchList).
 */
export default function MyPlacesScreen({
  device,
  onOpenPlace,
  onClose,
}: {
  device: Coordinates | null;
  onOpenPlace: (place: { id: string }) => void;
  onClose: () => void;
}) {
  // 나 탭 · 내 지도와 같은 서버 갈래입니다.
  const mine = useMyPlaceList(ALL_QUERY);
  // 검색어와 결과를 보여 주던 검색어는 가게 상세를 다녀와도 남깁니다(hooks/useKeptState, 2026-12-29 사용자 결정). 검색 화면을 스스로
  // 닫으면 비워, 다시 열 때는 내 장소 목록부터 봅니다.
  const [query, setQuery] = useKeptState("mymap.places.query", "");
  const kakao = usePlacePager();
  const matches = useKakaoMatches(kakao.places.map((result) => result.id));
  // 지금 결과를 보여 주는 검색어입니다. null이면 검색 전(내 장소 목록)입니다. 빈 결과 제목도 입력 중인 글자 대신 이것을 씁니다.
  const [searchedWord, setSearchedWord] = useKeptState<string | null>("mymap.places.searchedWord", null);
  const [error, setError] = useState("");
  // 찾기가 실패한 검색어입니다. "다시 불러오기"로 같은 검색어를 다시 찾습니다.
  const [failedWord, setFailedWord] = useState<string | null>(null);
  // 카카오 가게 상세에서 돌아올 때 내 지도 자리를 되살립니다("mymap").
  const openKakaoResult = useKakaoResultOpener(onOpenPlace, "mymap");

  async function search(keyword: string) {
    if (keyword.length < SEARCH_MIN_LENGTH) {
      // 앞 검색 결과를 남겨 두면 새 검색어의 결과처럼 보이므로 내 장소 목록으로 돌립니다.
      kakao.clear();
      setSearchedWord(null);
      setError("가게 이름이나 지역을 두 글자 이상 입력해 주세요.");
      return;
    }
    setError("");
    setFailedWord(null);
    try {
      // 늦게 온 앞 검색은 usePlacePager가 버립니다(null).
      const found = await kakao.start(() => eateryKeywordPager(keyword, device));
      if (found) setSearchedWord(keyword);
    } catch (cause) {
      kakao.clear();
      setSearchedWord(null);
      setError(errorMessage(cause, "가게를 찾지 못했어요."));
      setFailedWord(keyword);
    }
  }

  // 상세를 다녀와 다시 떴으면 남겨 둔 검색어로 결과를 다시 받습니다(결과 자체는 들고 있지 않음).
  const firstWord = useRef(searchedWord);
  useEffect(() => {
    if (firstWord.current) void search(firstWord.current);
    // 처음 한 번만 봅니다.
  }, []);

  function close() {
    clear();
    onClose();
  }

  function clear() {
    kakao.clear();
    setQuery("");
    setSearchedWord(null);
    setError("");
    setFailedWord(null);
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
    <SubScreen title="장소 검색" onClose={close} className="r-my-places">
      <SearchField
        label="가게 검색"
        value={query}
        onChange={setQuery}
        placeholder="가게 이름이나 지역 (예: 연남동 파스타)"
        onSubmit={() => void search(query.trim())}
        onClear={clear}
      />

      {/* 찾는 동안에는 수 줄을 비우고 목록 자리에 공통 불러오는 중 표시를 둡니다. */}
      <p className="r-my-places__count">
        <span>
          {isSearching || isMineLoading
            ? ""
            : isSearchResult
              ? `전체 장소 결과 ${rows.length}곳${kakao.hasMore ? " 이상" : ""}`
              : `내 장소 ${mine.first?.totalCount ?? rows.length}곳`}
        </span>
      </p>
      {error &&
        (failedWord ? (
          <RetryNote message={error} onRetry={() => void search(failedWord)} />
        ) : (
          <p className="r-error-box" role="alert">
            {error}
          </p>
        ))}
      {isMineFailed && (
        <EmptyState
          tone="error"
          title={MY_PLACES_LOAD_FAILED_TITLE}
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
              isFailed={kakao.isMoreFailed}
            />
          ) : (
            <ListMore
              hasMore={mine.hasMore}
              onMore={mine.loadMore}
              itemCount={rows.length}
              isLoading={mine.isLoadingMore}
              isFailed={mine.isMoreFailed}
            />
          )}
        </>
      ) : isSearching || isMineLoading ? (
        <EmptyState tone="loading" title="찾고 있어요…" />
      ) : (
        !isMineFailed && (
          <EmptyState
            icon="pin"
            title={isSearchResult ? `‘${searchedWord}’에 맞는 가게가 없어요` : MY_PLACES_EMPTY_TITLE}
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
