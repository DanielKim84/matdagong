import { useRef } from "react";
import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import PlaceThumb from "../../components/PlaceThumb";
import { findKakaoPlace } from "../../services/places";
import { kakaoNeighborhood, placePhoto, type Place } from "../../models/place";
import { formatDistance, formatNumber, mainCategory } from "../../utils/format";
import { distanceMeters, kakaoPlaceCoordinates, type Coordinates } from "../../utils/geo";
import { prepareMapReturn } from "../../utils/mapCamera";
import type { PlaceContext } from "../discover/discoverModel";
import { openKakaoPlace } from "../place/kakaoPlaceDetail";
import { placeQuote } from "../me/placeQuote";
import { myLeadTaster, type MyPlaceCategory } from "./myMapModel";

/**
 * 장소 검색 줄 하나입니다(보드 06-04). 내 지도 "장소 검색"(MyPlacesScreen)과 발견 검색 끝의 "맛객 기록 없는 가게"
 * (DiscoverStoreResults)가 같은 줄 모양을 씁니다.
 */
export type PlaceSearchRow = {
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

/** 카카오 검색 결과 한 곳을 장소 검색 줄로 만듭니다. known은 이미 아는 맛다공 장소(내 장소 등)이면 그 장소입니다. */
export function kakaoResultRow(
  result: KakaoPlaceResult,
  known: Place | undefined,
  device: Coordinates | null,
  onSelect: () => void,
): PlaceSearchRow {
  const distance = device ? formatDistance(distanceMeters(device, kakaoPlaceCoordinates(result))) : "";
  return {
    key: result.id,
    name: result.place_name,
    place: known,
    category: result.category_name,
    meta: [mainCategory(result.category_name), distance, kakaoNeighborhood(result)].filter(Boolean).join(" · "),
    quote: known ? placeQuote(known) : "",
    badge: { label: known?.recordCount ? `맛다공 기록 ${formatNumber(known.recordCount)}건` : "맛다공 기록 없음" },
    onSelect,
  };
}

/**
 * 맛다공 목록에 없는 카카오 가게를 여는 함수를 돌려줍니다. 맛다공에 이미 있는지 서버에 먼저 묻고, 있으면 그 장소의
 * 상세(다른 맛객 기록 · 하트 상태가 맞는 상세)로, 없거나 확인하지 못하면 카카오 가게 상세(kakao:…)로 엽니다.
 * 묻는 동안 다른 곳을 누르면 마지막 것만 엽니다. mapKey를 주면 카카오 상세에서 돌아올 때 그 지도 자리를 되살립니다.
 */
export function useKakaoResultOpener(onOpenPlace: (place: Place) => void, mapKey?: string) {
  const app = useAppData();
  const request = useRef(0);
  return async (result: KakaoPlaceResult, known?: Place) => {
    // 이미 받아 둔 내 장소(knownPlaceOf)면 묻지 않고 바로 맛다공 상세로 엽니다.
    if (known) {
      request.current++;
      onOpenPlace(known);
      return;
    }
    const requestId = ++request.current;
    const found = await findKakaoPlace(app.accessToken, result.id).catch(() => null);
    if (requestId !== request.current) return;
    if (found) {
      onOpenPlace(found);
      return;
    }
    // 카카오 가게는 내 장소가 아니라 돌아와도 고른 카드는 없고, 지도 자리만 되살아납니다.
    if (mapKey) prepareMapReturn(mapKey, result.id);
    openKakaoPlace(result);
  };
}

/** 장소 검색 줄 목록: 사진 · 이름 · "분류 · 거리 · 동네" · 한 줄 추천 · 알약 · 오른쪽 코랄 "선택"(보드 06-04). */
export function PlaceSearchList({ rows, ctx }: { rows: PlaceSearchRow[]; ctx: PlaceContext }) {
  const { photoFor } = useAppData();
  return (
    <ul className="r-my-places__list">
      {rows.map((row) => (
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
            <em className={row.badge.category ? `r-mymap-tag is-${row.badge.category}` : ""}>{row.badge.label}</em>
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
  );
}
