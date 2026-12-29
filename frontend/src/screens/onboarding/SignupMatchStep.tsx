import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ProfileCover } from "../../components/BrandAssets";
import Icon from "../../components/Icon";
import MascotArt from "../../components/MascotArt";
import { SortChip } from "../../components/FilterChips";
import StepProgress from "../../components/StepProgress";
import { EmptyState } from "../../components/ui";
import { useFitZoom } from "../../hooks/useFitZoom";
import { createSubscription } from "../../services/community";
import type { TasteTag } from "../../models/community";
import type { TagLimits } from "../../models/tasteTags";
import { errorMessage, retryLaterMessage } from "../../utils/errorMessage";
import { formatNumber } from "../../utils/format";
import { activityLabel, coverOf, introOf } from "../tasters/tasterData";
import { loadRecommendations, type LoadState, type Recommendation } from "./loadRecommendations";
import TasterPreviewSheet from "./TasterPreviewSheet";

type SortKey = "taste" | "subscribers";

const MATCH_SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "taste", label: "취향 높은순" },
  { value: "subscribers", label: "구독자 많은순" },
];

/**
 * 가입 3단계 · 맛객 추천(보드 04-04): "추천 맛객 N명"과 정렬 고르기, 맛객 탭 맨 위 큰 추천 카드(RecommendCard)와 같은 모양의
 * 맛객 카드(배경 사진 위 정렬 기준 알약(취향 높은순이면 취향 %(또는 인기), 구독자 많은순이면 구독자 수) · 이름 · 나머지 수·지역 ·
 * 소개 두 줄, 모든 카드 같은 크기)와 오른쪽 위 고르기
 * 동그라미, 왼쪽 위 "프로필 보기"(TasterPreviewSheet: 배경 사진 · 취향 태그 · 다녀온 맛집과 한마디, 거기서 바로 고르기), 아래 시작 버튼입니다.
 * 무료 구독은 한 번에 한 명이라(커뮤니티 모듈 SubscriptionService) 한 명만 고르고(다른 맛객을 고르면 바뀜, 다시 누르면 해제),
 * 고른 맛객이 있으면 버튼 하나("○○ 구독하고 시작하기")로 무료 구독과 시작을 함께 합니다. 고르지 않으면 구독 없이 시작합니다.
 * 취향을 골랐으면 취향 % 순, 아니면 많이 찾는 맛객으로 채웁니다(loadRecommendations).
 */
export default function SignupMatchStep({
  accessToken,
  tasteTags,
  tagLimits,
  hasPickedTags,
  onBack,
  onComplete,
}: {
  accessToken: string;
  /** 프로필 보기의 취향 태그를 분류별로 묶을 태그 사전(가입 2단계에서 받은 것) */
  tasteTags: TasteTag[];
  /** 묶음 순서를 정할 서버 분류 순서(태그 사전과 함께 받은 것) */
  tagLimits: TagLimits;
  /** 2단계에서 취향을 골랐는지입니다. 추천을 받기 전 제목을 정합니다(받은 뒤에는 실제 추천 이유를 따름). */
  hasPickedTags: boolean;
  onBack: () => void;
  onComplete: () => void;
}) {
  const fitZoom = useFitZoom();
  const [items, setItems] = useState<Recommendation[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("taste");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  // 추천을 못 받았을 때 빈 화면의 "다시 불러오기"가 올립니다.
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadState("loading");
    loadRecommendations(accessToken)
      .then((loaded) => {
        if (!active) return;
        setItems(loaded);
        setLoadState("ready");
      })
      .catch(() => {
        if (active) setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [accessToken, retryCount]);

  const selected = items.find((item) => item.taster.tasterId === selectedId)?.taster;
  const preview = items.find((item) => item.taster.tasterId === previewId);
  const toggle = (tasterId: string) => setSelectedId((current) => (current === tasterId ? null : tasterId));
  // 받기 전·못 받았을 때는 고른 취향이 있는지로 제목을 정해, 받은 뒤 "많이 찾는 맛객" → "취향이 비슷한 맛객"으로 깜빡이지 않게 합니다.
  const isByTaste = loadState === "ready" ? items.some((item) => item.reason === "taste") : hasPickedTags;
  const sorted =
    sortKey === "subscribers"
      ? [...items].sort((left, right) => (right.taster.subscriberCount ?? 0) - (left.taster.subscriberCount ?? 0))
      : items;

  async function start() {
    if (!selected) {
      onComplete();
      return;
    }
    setIsSubmitting(true);
    setError("");
    try {
      await createSubscription(accessToken, selected.tasterId, "FREE", null);
      onComplete();
    } catch (cause) {
      setError(errorMessage(cause, retryLaterMessage("구독하지 못했어요.")));
      setIsSubmitting(false);
    }
  }

  return (
    <main className="r-screen r-onboarding r-onboarding-signup r-signup-step r-signup-match" style={fitZoom}>
      <StepProgress step={3} total={3} label="가입 진행" onBack={onBack} className="r-onboarding-progress" />
      <div className="r-onboarding-signup__content">
        <header className="r-onboarding-heading">
          <h1 className="r-display">{isByTaste ? "취향이 비슷한 맛객을 추천해요." : "많이 찾는 맛객을 추천해요."}</h1>
          <p className="r-muted">
            {isByTaste
              ? "내 취향과 잘 맞는 맛객을 골라 함께 해보세요."
              : "지금은 구독자와 기록이 많은 맛객을 골라 함께 해보세요."}
          </p>
        </header>
        {loadState === "loading" ? (
          <EmptyState tone="loading" title="추천 맛객을 찾고 있어요…">
            <MascotArt pose={7} className="r-onboarding-empty-art" />
          </EmptyState>
        ) : !items.length ? (
          <EmptyState
            tone={loadState === "error" ? "error" : "empty"}
            title={loadState === "error" ? "맛객 추천을 불러오지 못했어요" : "아직 추천할 맛객이 없어요"}
            message="맛객 탭에서 언제든 찾아볼 수 있어요."
            action={
              loadState === "error"
                ? { label: "다시 불러오기", onClick: () => setRetryCount((count) => count + 1) }
                : undefined
            }
          >
            <MascotArt pose={9} className="r-onboarding-empty-art" />
          </EmptyState>
        ) : (
          <section aria-labelledby="signup-match-title">
            <div className="r-signup-match__head">
              <h2 id="signup-match-title" className="r-onboarding-subhead">
                추천 맛객 {items.length}명
              </h2>
              <SortChip value={sortKey} options={MATCH_SORT_OPTIONS} onChange={setSortKey} isAccent={false} />
            </div>
            <p className="r-signup-match__note">
              마음에 드는 맛객 한 명을 고르면 무료로 구독해요. 고르지 않고 시작해도 돼요.
            </p>
            <div className="r-signup-match__list" role="radiogroup" aria-label="구독할 맛객">
              {sorted.map(({ taster, recordCount, reason }) => {
                const isOn = taster.tasterId === selectedId;
                // 고른 정렬 기준을 왼쪽 알약으로 강조합니다(취향 높은순: 취향 %, 구독자 많은순: 구독자 수). 나머지는 아래 회색 줄에 둡니다.
                const tasteLabel = reason === "taste" ? `취향 ${taster.matchScore ?? 0}%` : "인기";
                const subscriberLabel = `구독자 ${formatNumber(taster.subscriberCount ?? 0)}명`;
                const isBySubscribers = sortKey === "subscribers";
                // 맛객 정보 순서는 어디서나 구독자 · 기록 · 지역입니다(맛객 탭 RecommendCard · 프로필 보기 시트와 같음).
                const meta = [
                  isBySubscribers ? tasteLabel : subscriberLabel,
                  `기록 ${formatNumber(recordCount)}곳`,
                  activityLabel(taster),
                ];
                return (
                  <div key={taster.tasterId} className={`r-signup-match__card ${isOn ? "is-on" : ""}`}>
                    <ProfileCover src={coverOf(taster)} />
                    {/* 카드 전체가 고르기 단추이고, 글자·동그라미는 그 위에 그림만 얹습니다(프로필 보기 단추는 따로 누름). */}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isOn}
                      aria-label={`${taster.tasterName} 고르기`}
                      className="r-signup-match__pick"
                      onClick={() => toggle(taster.tasterId)}
                    />
                    <span className="r-signup-match__copy" aria-hidden="true">
                      <em
                        className={isBySubscribers ? "is-subscribers" : reason === "taste" ? "is-taste" : "is-popular"}
                      >
                        {isBySubscribers ? subscriberLabel : tasteLabel}
                      </em>
                      <b className="r-display">{taster.tasterName}</b>
                      <small>{meta.filter(Boolean).join(" · ")}</small>
                      <span>“{introOf(taster)}”</span>
                    </span>
                    <span className="r-signup-match__radio" aria-hidden="true" />
                    <button
                      type="button"
                      className="r-signup-match__more"
                      onClick={() => setPreviewId(taster.tasterId)}
                    >
                      프로필 보기
                      <Icon name="chevron" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {error && (
          <p className="r-error-text" role="alert">
            {error}
          </p>
        )}
      </div>
      {/* 가입 화면(useFitZoom으로 키운 main) 밖 body에 그려 시트가 화면 크기대로 뜨게 합니다. */}
      {preview &&
        createPortal(
          <TasterPreviewSheet
            recommendation={preview}
            accessToken={accessToken}
            tasteTags={tasteTags}
            tagLimits={tagLimits}
            isSelected={preview.taster.tasterId === selectedId}
            onToggle={() => toggle(preview.taster.tasterId)}
            onClose={() => setPreviewId(null)}
          />,
          document.body,
        )}
      <div className="r-onboarding-footer">
        <button
          type="button"
          className="r-button r-button--primary r-button--block"
          disabled={isSubmitting || loadState === "loading"}
          onClick={() => void start()}
        >
          {isSubmitting ? "구독하는 중…" : selected ? `${selected.tasterName} 구독하고 시작하기` : "맛다공 시작하기"}
        </button>
      </div>
    </main>
  );
}
