import { useEffect, useRef, useState } from "react";
import ListMore from "../../components/ListMore";
import PlaceSearchList, { kakaoResultRow } from "../../components/PlaceSearchList";
import { SectionHead } from "../../components/ui";
import { useKakaoResultOpener } from "../../hooks/useKakaoResultOpener";
import { usePlacePager } from "../../hooks/usePlacePager";
import { eateryKeywordPager } from "../../services/kakao";
import { isSameKakaoPlace, type Place } from "../../models/place";
import { errorMessage, retryLaterMessage } from "../../utils/errorMessage";
import type { Coordinates } from "../../utils/geo";
import { useMyPlaceSources } from "../me/myPlaceCollection";
import { knownPlaceOf } from "../mymap/myMapModel";
import type { PlaceContext } from "./discoverModel";

/**
 * 발견 검색 결과 아래에 이어 붙이는 "맛객 기록 없는 가게"(2026-12-16, 사용자 결정)입니다. 결과 끝 "맛객 기록 없는 가게도
 * 찾아보기"를 누르면 같은 화면에서 구분 제목 아래로 카카오 음식점·카페를 20곳씩 이어 보여 줍니다(끝에 닿으면 더 받음).
 * 줄 모양은 내 지도 "장소 검색"과 같고(components/PlaceSearchList), 위에 이미 나온 맛객 추천 가게와 맛다공 기록이 있는 가게는 빼서
 * 모두 "맛다공 기록 없음"입니다. 누르면 기록 없는 가게 상세(하트 · 가게 정보 · 길찾기)로 갑니다.
 */
export default function DiscoverStoreResults({
  query,
  device,
  shownPlaces,
  ctx,
  onOpenPlace,
}: {
  query: string;
  device: Coordinates | null;
  /** 위 발견 검색 결과(맛객 추천). 같은 가게를 두 번 보이지 않게 뺍니다. */
  shownPlaces: Place[];
  ctx: PlaceContext;
  onOpenPlace: (place: Place) => void;
}) {
  const { knownPlaces } = useMyPlaceSources();
  const kakao = usePlacePager();
  const [error, setError] = useState("");
  const openKakaoResult = useKakaoResultOpener(onOpenPlace);
  // 위치가 바뀔 때마다 다시 찾지 않도록 검색을 시작할 때의 위치만 씁니다(거리 순 정렬 기준).
  const deviceRef = useRef(device);
  deviceRef.current = device;
  const startSearch = useRef(kakao.start);
  startSearch.current = kakao.start;

  useEffect(() => {
    setError("");
    // 늦게 온 앞 검색은 usePlacePager가 버립니다(null).
    startSearch
      .current(() => eateryKeywordPager(query, deviceRef.current))
      .catch((cause) => setError(errorMessage(cause, retryLaterMessage("가게를 찾지 못했어요."))));
  }, [query]);

  const rows = kakao.places
    .filter((result) => !shownPlaces.some((place) => isSameKakaoPlace(place, result.id)))
    .map((result) => ({ result, known: knownPlaceOf(result, knownPlaces) }))
    .filter(({ known }) => !known?.recordCount)
    .map(({ result, known }) => kakaoResultRow(result, known, device, () => void openKakaoResult(result, known)));

  return (
    <section className="r-discover-stores" aria-labelledby="discover-stores-title">
      <SectionHead title="맛객 기록 없는 가게" titleId="discover-stores-title" />
      {error ? (
        <p className="r-error-box" role="alert">
          {error}
        </p>
      ) : kakao.isLoading ? (
        <p className="r-discover-stores__note" role="status">
          찾고 있어요…
        </p>
      ) : rows.length || kakao.hasMore ? (
        <>
          {/* 첫 묶음이 모두 위 결과와 겹쳐도 더 받을 곳이 있으면 ListMore가 이어 받습니다. */}
          <PlaceSearchList rows={rows} ctx={ctx} />
          <ListMore
            hasMore={kakao.hasMore}
            onMore={() => void kakao.loadMore()}
            itemCount={kakao.places.length}
            isLoading={kakao.isLoadingMore}
          />
        </>
      ) : (
        <p className="r-discover-stores__note">‘{query}’에 맞는 다른 가게가 없어요. 지역 이름을 함께 넣어 보세요.</p>
      )}
    </section>
  );
}
