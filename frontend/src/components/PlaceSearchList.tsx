import { kakaoRowMeta, placePhoto, type PlaceSummary } from "../models/place";
import { placeQuote } from "../screens/me/placeQuote";
import type { MyPlaceCategory } from "../screens/mymap/myMapModel";
import { formatNumber } from "../utils/format";
import type { Coordinates } from "../utils/geo";
import Icon from "./Icon";
import PlaceThumb from "./PlaceThumb";
import SubscribedPhotoBadge from "./SubscribedPhotoBadge";

/**
 * 장소 검색 줄 하나입니다(보드 06-04). 내 지도 "장소 검색"(MyPlacesScreen)과 발견 검색 끝의 "맛객 기록 없는 가게"
 * (DiscoverStoreResults)가 같은 줄 모양을 씁니다.
 */
export type PlaceSearchRow = {
  key: string;
  name: string;
  place?: PlaceSummary;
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
  known: PlaceSummary | undefined,
  device: Coordinates | null,
  onSelect: () => void,
): PlaceSearchRow {
  return {
    key: result.id,
    name: result.place_name,
    place: known,
    category: result.category_name,
    meta: kakaoRowMeta(result, device),
    quote: known ? placeQuote(known) : "",
    badge: { label: recordLabel(known) },
    onSelect,
  };
}

/** 맛다공 기록 수 알약입니다. 목록 줄의 recordCount는 나를 뺀 다른 맛객 수라 내 기록이 있으면 하나 더합니다. */
function recordLabel(known: Pick<PlaceSummary, "recordCount" | "mine"> | undefined): string {
  const count = known ? known.recordCount + (known.mine ? 1 : 0) : 0;
  return count ? `맛다공 기록 ${formatNumber(count)}건` : "맛다공 기록 없음";
}

/**
 * 장소 검색 줄 목록: 사진 · 이름 · "분류 · 거리 · 동네" · 한 줄 추천 · 알약 · 오른쪽 코랄 "선택"(보드 06-04).
 * 맛다공 장소의 대표 맛객이 내가 구독한 맛객이면 다른 장소 카드처럼 사진 왼쪽 위에 얼굴 + "구독" 알약을 얹습니다(SubscribedPhotoBadge).
 * 카카오 가게를 여는 동작은 hooks/useKakaoResultOpener입니다.
 */
export default function PlaceSearchList({ rows }: { rows: PlaceSearchRow[] }) {
  return (
    <ul className="r-my-places__list">
      {rows.map((row) => (
        <li key={row.key}>
          {row.place ? (
            <PlaceThumb
              place={row.place}
              photo={placePhoto(row.place)}
              fallback="icon"
              className="r-my-places__thumb"
              badge={<SubscribedPhotoBadge place={row.place} />}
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
