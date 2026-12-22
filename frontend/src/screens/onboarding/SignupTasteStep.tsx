import TasteTagPicker from "../../components/TasteTagPicker";
import StepProgress from "../../components/StepProgress";
import { EmptyState } from "../../components/ui";
import { useFitZoom } from "../../hooks/useFitZoom";
import type { TasteTag } from "../../models/community";
import {
  PROFILE_TASTE_GROUPS,
  sortGroupsByCatalog,
  tagLimitOf,
  type TagLimits,
  type TasteTagGroup,
} from "../../models/tasteTags";
import type { LoadState } from "./loadRecommendations";

/**
 * 가입 때 칩을 바로 펼쳐 보여 주는 분류입니다(보드 04-03: 음식 종류 · 맛·특징 · 카페·디저트).
 * 여행·분위기·"누구와·언제"는 나중에 골라도 되는 덤이라 프로필 편집처럼 분류 줄만 두고 누르면 시트에서 고릅니다.
 * 취향 %는 내가 고른 분류만 세므로(서버 TasterQuery) 덤을 안 골라도 추천이 되고, 하나도 안 골라도 인기 맛객을 추천합니다(loadRecommendations).
 * 관리자가 바꾸는 값이 아니라 화면 구성(보드 04-03) 규칙이고, 두 묶음 안의 순서만 서버 분류 순서(sortGroupsByCatalog)를 따릅니다.
 */
const FIRST_GROUPS: readonly TasteTagGroup[] = ["CUISINE", "TASTE", "CAFE"];
const MORE_GROUPS = PROFILE_TASTE_GROUPS.filter((group) => !FIRST_GROUPS.includes(group));

type Props = {
  tasteTags: TasteTag[];
  /** 분류별 고를 수 있는 수(태그 사전과 함께 받음, app/usePublicInfo). */
  tagLimits: TagLimits;
  tagsState: LoadState;
  value: string[];
  onChange: (tags: string[]) => void;
  error: string;
  isSubmitting: boolean;
  onBack: () => void;
  /** 취향 목록을 다시 받습니다(못 받았을 때 빈 화면의 버튼). */
  onRetryTags: () => void;
  /** 고른 취향으로 다음 단계로 갑니다. 빈 배열이면 취향 없이 갑니다. */
  onSubmit: (tags: string[]) => void;
};

/**
 * 가입 2단계 · 취향 태그(보드 04-03): "어떤 맛집을 찾으시나요?" → 분류마다 "음식 종류 2/10"처럼 제목과
 * 칩을 바로 펼쳐 고르고(TasteTagPicker inline, 제목 앞에 분류 아이콘·색, 칩은 보드 모양 회색 테두리 칩에 코랄 #, "더 고르기" 시트 칩도 같은 모양), 여행·분위기·"누구와·언제"는 "더 고르기" 아래 분류 줄을 눌러 시트에서 고릅니다. 고르지 않아도 다음으로 갑니다.
 * 보드의 찾는 분야(식당·카페·둘 다) 고르기는 두지 않고 모든 분류를 보여 줍니다(2026-12-11 사용자 결정, board-gaps.md).
 * 나중에 프로필 편집의 취향 태그에서 바꿀 수 있습니다.
 */
export default function SignupTasteStep({
  tasteTags,
  tagLimits,
  tagsState,
  value,
  onChange,
  error,
  isSubmitting,
  onBack,
  onRetryTags,
  onSubmit,
}: Props) {
  const fitZoom = useFitZoom();
  // 태그 목록을 못 받으면 다시 불러오거나, 취향 없이 가입을 마치고 설정에서 고르게 합니다.
  const hasNoTags = tagsState === "error" || (tagsState === "ready" && !tasteTags.length);
  const limitOf = (group: TasteTagGroup) => tagLimitOf(tagLimits, group, "profile");
  return (
    <main className="r-screen r-onboarding r-onboarding-signup r-signup-step" style={fitZoom}>
      <StepProgress step={2} total={3} label="가입 진행" onBack={onBack} className="r-onboarding-progress" />
      <div className="r-onboarding-signup__content">
        <header className="r-onboarding-heading">
          <h1 className="r-display">어떤 맛집을 찾으시나요?</h1>
          <p className="r-muted">좋아하는 태그를 골라주세요.</p>
        </header>
        {tagsState === "loading" ? (
          <EmptyState tone="loading" title="취향 목록을 불러오고 있어요…" />
        ) : hasNoTags ? (
          <EmptyState
            icon="tag"
            tone={tagsState === "error" ? "error" : "empty"}
            title="취향 목록을 불러오지 못했어요"
            message="다시 불러오거나, 가입을 먼저 마치고 설정에서 취향을 골라 주세요."
            action={tagsState === "error" ? { label: "다시 불러오기", onClick: onRetryTags } : undefined}
          />
        ) : (
          <>
            <section className="r-onboarding-section" aria-label="좋아하는 취향">
              <TasteTagPicker
                options={tasteTags}
                value={value}
                onChange={onChange}
                groups={sortGroupsByCatalog(FIRST_GROUPS, tagLimits)}
                limitOf={limitOf}
                inline
                hasIcon
              />
            </section>
            <section className="r-onboarding-section" aria-labelledby="signup-more-title">
              <h2 id="signup-more-title" className="r-onboarding-subhead">
                더 고르기 <small>선택 · 나중에 골라도 돼요</small>
              </h2>
              <TasteTagPicker
                options={tasteTags}
                value={value}
                onChange={onChange}
                groups={sortGroupsByCatalog(MORE_GROUPS, tagLimits)}
                limitOf={limitOf}
              />
            </section>
          </>
        )}
        {error && (
          <p className="r-error-text" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="r-onboarding-footer">
        <button
          type="button"
          className="r-button r-button--primary r-button--block"
          disabled={isSubmitting || tagsState === "loading"}
          onClick={() => onSubmit(hasNoTags ? [] : value)}
        >
          {isSubmitting ? "저장하는 중…" : "다음"}
        </button>
      </div>
    </main>
  );
}
