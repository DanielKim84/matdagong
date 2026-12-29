import type { ReactNode } from "react";
import type { PlaceInfo } from "../models/place";
import PlaceThumb from "./PlaceThumb";

/**
 * 맛집 목록 한 줄의 공통 카드입니다(발견 목록, 맛집 다이어리, 맛객 프로필 기록). 흰 카드에 사진 · 이름 · 한 줄 정보 ·
 * 덧붙임을 같은 모양으로 그리고, 오른쪽에 하트·표시 같은 덧붙임(trailing)을 둡니다.
 * 목록마다 모양을 따로 만들지 않고 이 카드를 씁니다.
 */
export default function PlaceCard({
  place,
  photo,
  meta,
  detail,
  status,
  photoBadge,
  trailing,
  onOpen,
}: {
  place: Pick<PlaceInfo, "id" | "name" | "category" | "closed">;
  photo?: string;
  /** 2줄: 가게 설명("분류 · 거리 · 동네"). 다른 목록 카드와 같은 옅은 알약(.r-list-meta)으로 그립니다. */
  meta?: string;
  /** 3줄: 한마디(한 줄 추천, 한 줄에서 …) */
  detail?: ReactNode;
  /** 4줄: 상태 알약(공개 범위 등). 나 탭 목록 카드의 상태 줄과 같은 자리입니다. */
  status?: ReactNode;
  /** 사진 왼쪽 위에 얹는 표시("구독 중", SubscribedPhotoBadge) */
  photoBadge?: ReactNode;
  trailing?: ReactNode;
  onOpen: () => void;
}) {
  return (
    <div className="r-place-card">
      <button type="button" className="r-place-card__main" onClick={onOpen}>
        <PlaceThumb place={place} photo={photo} fallback="icon" className="r-place-card__thumb" badge={photoBadge} />
        <span className="r-place-card__copy">
          <b>{place.name}</b>
          {(meta || place.closed) && (
            <small className="r-place-card__meta">
              {place.closed && <span className="r-closed-pill">폐업</span>}
              {meta && <span className="r-list-meta">{meta}</span>}
            </small>
          )}
          {detail}
          {status && <span className="r-place-card__status">{status}</span>}
        </span>
      </button>
      {trailing}
    </div>
  );
}
