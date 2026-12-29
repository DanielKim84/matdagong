import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { useMyRecordIds } from "../../app/useMyRecordIds";
import { go } from "../../app/navigation";
import { Avatar } from "../../components/BrandAssets";
import Icon, { type IconName } from "../../components/Icon";
import PlaceThumb from "../../components/PlaceThumb";
import Sheet from "../../components/Sheet";
import SubscribedPhotoBadge from "../../components/SubscribedPhotoBadge";
import TasteScore from "../../components/TasteScore";
import { placeRowMeta } from "../../models/place";
import { tasterQuote } from "../../models/recordReason";
import { formatRelativeTime } from "../../utils/format";
import { openDirections, sharePlaceWithNotice } from "../../utils/placeLinks";
import TasterReportSheet from "../tasters/TasterReportSheet";
import { NEW_BADGE_MS, type FeedRecord } from "./feedRecords";

/**
 * 피드 기록 한 장(보드 07-01): 작성자와 신뢰·취향 % · "2시간 전 · 새로운 기록" · 오른쪽 ⋯ → 둥근 큰 사진 → 가게 이름 · > →
 * "분류 · 동네" → 한 줄 추천. 카드 바탕 없이 줄 사이를 옅은 선으로 나눕니다. 사진·이름을 누르면 맛집 상세로 가고, ⋯에서
 * 공유·길찾기·가볼 곳 저장·프로필·신고를 엽니다(신고는 맛집 상세와 같은 신고 시트 TasterReportSheet, 2026-12-29 사용자 결정). 신뢰·취향 %, "분류 · 동네", 길찾기는 보드에 없지만 보드 적용 때 빠진 정보라 되살렸습니다
 * (2026-12-28, board-gaps.md). 길찾기는 옛 카드 아래 버튼 줄 대신 ⋯ 메뉴에 둡니다.
 * showsSubscribed면(피드 "전체" 탭) 내가 구독한 맛객의 기록 사진 왼쪽 위에 다른 장소 카드와 같은 얼굴 + "구독" 알약을 얹습니다
 * (SubscribedPhotoBadge). "구독" 탭은 모두 구독한 맛객이라 두지 않습니다.
 */
export default function FeedCard({
  record,
  showsSubscribed = false,
}: {
  record: FeedRecord;
  showsSubscribed?: boolean;
}) {
  const { likedPlaceIds, reportedTasterIds, isMyTasterId, actions } = useAppData();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const { place, taster, author } = record;
  const isLiked = likedPlaceIds.includes(place.id);
  // 내 기록이 있는 곳은 하트를 쓰지 않으므로 ⋯ 메뉴에서 가볼 곳 저장을 뺍니다(발견 목록의 "내 기록"과 같은 규칙).
  const hasMyRecord = useMyRecordIds().has(place.id);
  const when = formatRelativeTime(taster.recordedAt);
  const isNew = record.time > 0 && Date.now() - record.time < NEW_BADGE_MS;
  // 거리는 넣지 않습니다(피드는 위치를 묻지 않음): "한식 · 마포구 연남동"
  const meta = placeRowMeta(place);
  const headline = tasterQuote(taster);
  const menu: { icon: IconName; label: string; onPick: () => void }[] = [
    { icon: "share", label: "맛집 공유", onPick: () => void sharePlaceWithNotice(place, actions.notify) },
    { icon: "route", label: "길찾기", onPick: () => openDirections(place) },
    ...(hasMyRecord
      ? []
      : [
          {
            icon: "heart" as const,
            label: isLiked ? "가볼 곳에서 빼기" : "가볼 곳에 저장",
            onPick: () => void actions.chooseLike(place.id, place),
          },
        ]),
    { icon: "user", label: `${author.name} 프로필 보기`, onPick: () => go("profile", author.id) },
    // 신고는 맛집 상세 기록 메뉴(PlaceRecordMenu)와 같은 규칙입니다: 내 기록과 이미 신고해 확인 중인 맛객에게는 두지 않습니다(2026-12-29).
    ...(isMyTasterId(author.id) || reportedTasterIds.includes(author.id)
      ? []
      : [{ icon: "alert" as const, label: "이 기록 신고하기", onPick: () => setIsReportOpen(true) }]),
  ];

  return (
    <article className="r-feed-card">
      <header className="r-feed-card__head">
        <button type="button" className="r-feed-card__author" onClick={() => go("profile", author.id)}>
          <Avatar src={author.avatar} name={author.name} variant={author.variant} />
          <span className="r-feed-card__who">
            {/* 자리가 좁아 점수는 목록 카드처럼 작은 칩 하나(신뢰가 있으면 신뢰, 없으면 취향)이고, 이름이 길면 이름만 …로 줄입니다. */}
            <span className="r-feed-card__name">
              <b>{author.name}</b>
              <TasteScore taster={author} isCompact />
            </span>
            {/* 남긴 뒤 내용을 고친 기록은 "수정됨"을 붙입니다(고쳐도 구독자 알림은 다시 보내지 않으므로 여기서 알 수 있게). */}
            <small>
              {[when, isNew ? "새로운 기록" : "기록", taster.editedAt ? "수정됨" : ""].filter(Boolean).join(" · ")}
            </small>
          </span>
        </button>
        <button
          type="button"
          className="r-icon-button r-feed-card__more"
          aria-label={`${place.name} 기록 더 보기`}
          onClick={() => setIsMenuOpen(true)}
        >
          <Icon name="more" />
        </button>
      </header>

      <button
        type="button"
        className="r-feed-card__photo"
        onClick={() => go("place", place.id)}
        aria-label={`${place.name} 맛집 보기`}
      >
        {record.photo ? (
          <img src={record.photo} alt="" loading="lazy" decoding="async" />
        ) : (
          <PlaceThumb place={place} fallback="icon" className="r-feed-card__no-photo" />
        )}
        {showsSubscribed && <SubscribedPhotoBadge tasterId={author.id} />}
      </button>

      <button type="button" className="r-feed-card__title" onClick={() => go("place", place.id)}>
        <b>{place.name}</b>
        <Icon name="chevron" />
      </button>
      {meta && <small className="r-feed-card__meta">{meta}</small>}
      {headline && <p className="r-feed-card__note">“{headline}”</p>}

      {isMenuOpen && (
        <Sheet title={place.name} onClose={() => setIsMenuOpen(false)} className="r-record-menu">
          <div className="r-record-menu__list">
            {menu.map((item) => (
              <button
                key={item.label}
                type="button"
                className="r-card r-record-menu__item is-compact"
                onClick={() => {
                  setIsMenuOpen(false);
                  item.onPick();
                }}
              >
                <span className="r-record-menu__icon">
                  <Icon name={item.icon} filled={item.icon === "heart" && isLiked} />
                </span>
                <span className="r-record-menu__copy">
                  <b>{item.label}</b>
                </span>
                <Icon name="chevron" />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {isReportOpen && (
        <TasterReportSheet
          tasterId={author.id}
          tasterName={author.name}
          placeId={place.id}
          onClose={() => setIsReportOpen(false)}
        />
      )}
    </article>
  );
}
