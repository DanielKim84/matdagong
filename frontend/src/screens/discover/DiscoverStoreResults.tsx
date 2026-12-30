import { useEffect, useRef, useState } from "react";
import ListMore from "../../components/ListMore";
import RetryNote from "../../components/RetryNote";
import PlaceSearchList, { kakaoResultRow } from "../../components/PlaceSearchList";
import { EmptyState, SectionHead } from "../../components/ui";
import { useKakaoResultOpener } from "../../hooks/useKakaoResultOpener";
import { roundedArea } from "../../hooks/useMapPins";
import { usePlacePager } from "../../hooks/usePlacePager";
import { useKakaoMatches } from "../../hooks/useKakaoMatches";
import { eateryKeywordPager } from "../../services/kakao";
import { isSameKakaoPlace, type PlaceSummary } from "../../models/place";
import type { Coordinates, GeoBounds } from "../../utils/geo";

/**
 * 발견 검색 결과 아래에 이어 붙이는 "맛객 기록 없는 가게"(2026-12-16, 사용자 결정)입니다. 결과 끝 "맛객 기록 없는 가게도
 * 찾아보기"를 누르면 같은 화면에서 구분 제목 아래로 카카오 음식점·카페를 20곳씩 이어 보여 줍니다(끝에 닿으면 더 받음). 위 맛객
 * 추천 결과와 같이 지금 보이는 지도 범위(area, 목록과 같은 반올림) 안의 가게만 찾고, 범위가 바뀌면 다시 찾습니다(2026-12-22 사용자 지시).
 * 줄 모양은 내 지도 "장소 검색"과 같고(components/PlaceSearchList), 위에 이미 나온 맛객 추천 가게와 맛다공 기록이 있는 가게는 빼서
 * 모두 "맛다공 기록 없음"입니다(맛다공에 있는지는 받은 가게만 서버에 물음, MyPlaceService.lookup). 누르면 기록 없는 가게 상세(하트 · 가게 정보 · 길찾기)로 갑니다.
 */
export default function DiscoverStoreResults({
  query,
  area,
  device,
  shownPlaces,
  onOpenPlace,
}: {
  query: string;
  /** 지금 보이는 지도 범위(발견 목록이 쓰는 범위와 같음) */
  area: GeoBounds;
  device: Coordinates | null;
  /** 위 발견 검색 결과(맛객 추천, 지금까지 받은 묶음). 같은 가게를 두 번 보이지 않게 뺍니다. */
  shownPlaces: PlaceSummary[];
  onOpenPlace: (place: { id: string }) => void;
}) {
  const kakao = usePlacePager();
  const matches = useKakaoMatches(kakao.places.map((result) => result.id));
  const [error, setError] = useState("");
  // "다시 불러오기"로 같은 검색을 다시 보내는 번호입니다.
  const [round, setRound] = useState(0);
  const openKakaoResult = useKakaoResultOpener(onOpenPlace);
  // 위치가 바뀔 때마다 다시 찾지 않도록 검색을 시작할 때의 위치만 씁니다(거리 순 정렬 기준).
  const deviceRef = useRef(device);
  deviceRef.current = device;
  const startSearch = useRef(kakao.start);
  startSearch.current = kakao.start;
  // 지도가 아주 조금 움직일 때마다 다시 찾지 않게 목록과 같이 반올림한 범위로 비교합니다.
  const areaKey = JSON.stringify(roundedArea(area));

  useEffect(() => {
    setError("");
    const within = JSON.parse(areaKey) as GeoBounds;
    // 늦게 온 앞 검색은 usePlacePager가 버립니다(null).
    startSearch
      .current(() => eateryKeywordPager(query, deviceRef.current, within))
      // 옆에 "다시 불러오기"가 있어 한 줄로만 알립니다(카카오 검색 실패 글의 "잠시 후 다시 시도" 꼬리는 붙이지 않음).
      .catch(() => setError("가게를 불러오지 못했어요."));
  }, [query, areaKey, round]);

  const rows = kakao.places
    .filter((result) => !shownPlaces.some((place) => isSameKakaoPlace(place, result.id)))
    .map((result) => ({ result, known: matches.get(result.id)?.place }))
    .filter(({ known }) => !known?.recordCount && !known?.mine)
    .map(({ result, known }) => kakaoResultRow(result, known, device, () => void openKakaoResult(result, known)));

  return (
    <section className="r-discover-stores" aria-labelledby="discover-stores-title">
      <SectionHead title="맛객 기록 없는 가게" titleId="discover-stores-title" />
      {error ? (
        <RetryNote message={error} onRetry={() => setRound((value) => value + 1)} />
      ) : kakao.isLoading ? (
        <EmptyState tone="loading" title="찾고 있어요…" />
      ) : rows.length || kakao.hasMore ? (
        <>
          {/* 첫 묶음이 모두 위 결과와 겹쳐도 더 받을 곳이 있으면 ListMore가 이어 받습니다. */}
          <PlaceSearchList rows={rows} />
          <ListMore
            hasMore={kakao.hasMore}
            onMore={() => void kakao.loadMore()}
            itemCount={kakao.places.length}
            isLoading={kakao.isLoadingMore}
            isFailed={kakao.isMoreFailed}
          />
        </>
      ) : (
        // 지금 보이는 지도 범위 안만 찾으므로 지역 이름을 넣으라고 하지 않고 지도를 움직이라고 알립니다(전국을 찾는 내 지도 장소 검색과 다름).
        <p className="r-discover-stores__note">
          ‘{query}’에 맞는 다른 가게가 지도 안에 없어요. 지도를 넓히거나 옮겨 보세요.
        </p>
      )}
    </section>
  );
}
