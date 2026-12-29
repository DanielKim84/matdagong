import Icon from "../../components/Icon";
import PlaceThumb from "../../components/PlaceThumb";
import Sheet from "../../components/Sheet";
import TasterAvatar from "../../components/TasterAvatar";
import { EmptyState } from "../../components/ui";
import type { TasteTag } from "../../models/community";
import { placePhoto, placeRowMeta } from "../../models/place";
import type { TagLimits } from "../../models/tasteTags";
import { tasterQuote } from "../../models/recordReason";
import { formatNumber } from "../../utils/format";
import ProfileCoverGallery from "../tasters/ProfileCoverGallery";
import { TasteGroupRows } from "../tasters/TasteGroups";
import { activityLabel, coversOf, introOf, tagsOf } from "../tasters/tasterData";
import { useTasterPlaces } from "../tasters/useTasterPlaces";
import type { Recommendation } from "./loadRecommendations";

/** 다녀온 맛집은 고르는 데 도움이 될 만큼만 보여 줍니다. */
const PLACE_LIMIT = 5;

/**
 * 가입 3단계에서 맛객 카드의 "프로필 보기"로 여는 맛객 미리 보기입니다. 가입 중에는 앱 화면(맛객 프로필 #profile)으로 갈 수 없어
 * 같은 내용을 시트로 보여 줍니다: 배경 사진(넘겨 보기) · 얼굴 · 이름과 취향 %(또는 인기) · 다녀온 곳·구독자 수 · 소개 전체,
 * 취향 태그(맛객 프로필과 같은 TasteGroupRows), 다녀온 맛집(사진 · 이름 · 분류·동네 · 이 맛객의 한마디).
 * 아래 버튼으로 바로 고르거나 고른 것을 풀 수 있습니다(무료 구독은 한 명이라 다른 맛객을 고르면 바뀜).
 */
export default function TasterPreviewSheet({
  recommendation,
  accessToken,
  tasteTags,
  tagLimits,
  isSelected,
  onToggle,
  onClose,
}: {
  recommendation: Recommendation;
  accessToken: string;
  tasteTags: TasteTag[];
  tagLimits: TagLimits;
  isSelected: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const { taster, recordCount, reason } = recommendation;
  // 다녀온 맛집은 시트를 열 때 이 맛객의 공개 기록만 받습니다(PlaceBrowseService.byTaster).
  const tasterPlaces = useTasterPlaces(accessToken, taster.tasterId);
  const places = tasterPlaces.places;
  const area = activityLabel(taster);
  return (
    <Sheet title={`${taster.tasterName} 프로필`} onClose={onClose} className="r-taster-preview">
      <ProfileCoverGallery covers={coversOf(taster)} ref={null} />
      <div className="r-taster-preview__head">
        <TasterAvatar taster={taster} className="r-tasters-avatar r-tasters-avatar--lg" />
        <span>
          <b>
            {taster.tasterName}
            {/* 취향 %는 노랑(맛객 탭과 같음), 인기는 가입 카드처럼 코랄 */}
            <span className={`r-match ${reason === "taste" ? "r-match--taste" : "r-match--popular"}`}>
              {reason === "taste" ? `취향 ${taster.matchScore ?? 0}%` : "인기"}
            </span>
          </b>
          <small>
            {[`구독자 ${formatNumber(taster.subscriberCount ?? 0)}명`, `기록 ${formatNumber(recordCount)}곳`, area]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
      </div>
      <p className="r-taster-preview__intro">“{introOf(taster)}”</p>

      <section className="r-taster-preview__section">
        <h3>취향 태그</h3>
        <TasteGroupRows tags={tagsOf(taster)} tasteTags={tasteTags} tagLimits={tagLimits} />
      </section>

      <section className="r-taster-preview__section">
        <h3>
          다녀온 맛집 <small>{formatNumber(recordCount)}곳</small>
        </h3>
        {tasterPlaces.status === "loading" ? (
          <EmptyState tone="loading" title="다녀온 맛집을 불러오고 있어요…" />
        ) : places.length ? (
          <ul className="r-taster-preview__places">
            {places.slice(0, PLACE_LIMIT).map((place) => {
              // 맛객별 목록 줄의 대표 기록(lead)이 이 맛객의 기록입니다(PlaceBrowseService.byTaster).
              const record = place.lead;
              // 다른 목록 줄처럼 한 줄 추천(추천 이유 첫 줄)만 보여 줍니다. 자세한 이야기까지 이으면 줄바꿈이 섞인 채 …로 잘립니다.
              const quote = tasterQuote(record);
              return (
                <li key={place.id}>
                  <PlaceThumb place={place} photo={placePhoto(place)} />
                  <span>
                    <b>{place.name}</b>
                    <small>{placeRowMeta(place)}</small>
                    {quote && <em>“{quote}”</em>}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="r-muted">공개한 맛집 기록을 아직 불러오지 못했어요.</p>
        )}
      </section>

      {/* 시트 바닥에 붙는 버튼 줄은 태그 고르기 시트(ui.css .r-taste-picker-sheet__actions)와 같은 모양입니다. */}
      <div className="r-taste-picker-sheet__actions">
        <button
          type="button"
          className={`r-button r-button--block ${isSelected ? "r-button--secondary" : "r-button--primary"}`}
          onClick={() => {
            onToggle();
            onClose();
          }}
        >
          {isSelected ? (
            "고르지 않을래요"
          ) : (
            <>
              <Icon name="check" />이 맛객 고르기
            </>
          )}
        </button>
      </div>
    </Sheet>
  );
}
