import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import TasteTagPicker from "../../components/TasteTagPicker";
import { PROFILE_TASTE_GROUPS, sortGroupsByCatalog, tagLimitOf } from "../../models/tasteTags";
import type { TagRequestKind } from "../TasteTagRequestScreen";
import EditNotice from "./EditNotice";
import type { ProfileForm } from "./useProfileForm";

/**
 * 취향 태그(#profile-edit/taste, 보드 15-03)입니다.
 * 가입 때 건너뛴 사람이 가장 많이 고치는 곳이라 확인용이 아니라 고르는 화면으로 둡니다:
 * 지구본 안내 → 하트 "취향 태그"(분류마다 흰 줄: 분류 아이콘 · 이름 · 고른 태그 · "선택 N/한도" · ›,
 * 줄을 누르면 그 분류 태그를 모두 펼친 시트, 가입 2단계의 "더 고르기"와 같은 TasteTagPicker) → "태그 제안하기"입니다.
 * 보드의 작은 분야 칩 줄은 두지 않고 모든 분류를 접어 보여 줍니다(2026-12-11 사용자 결정, board-gaps.md).
 * 나만 보는 피하고 싶은 조건은 공개 취향과 성격이 달라 따로 화면(AvoidTagsTab, #profile-edit/avoid)에 둡니다.
 * 고른 태그는 맛객 프로필에 보이고 맛객 취향 %에도 쓰입니다.
 */
export default function TasteTagsTab({
  form,
  onRequestTag,
}: {
  form: ProfileForm;
  onRequestTag: (kind: TagRequestKind) => void;
}) {
  const { tagLimits } = useAppData();
  return (
    <section className="settings-panel taste-settings-panel" aria-label="취향 태그 설정">
      <EditNotice
        icon="globe"
        title="내 취향 태그입니다"
        message="맛객 프로필에 보이고, 나와 입맛이 맞는 맛객을 찾는 데에도 쓰여요."
      />
      <section className="taste-settings-block" aria-labelledby="taste-like-title">
        <h2 id="taste-like-title" className="taste-section-heading">
          {/* 제목 앞 아이콘은 말머리처럼 바탕 없이 색만(공개 프로필 편집의 "취향 태그" 줄과 같은 하트 · 코랄) */}
          <Icon name="heart" className="r-tone--brand" />
          취향 태그
        </h2>
        <p>좋아하는 음식과 분위기를 골라요.</p>
        <TasteTagPicker
          options={form.positiveOptions}
          value={form.tasteTags}
          groups={sortGroupsByCatalog(PROFILE_TASTE_GROUPS, tagLimits)}
          limitOf={(group) => tagLimitOf(tagLimits, group, "profile")}
          onChange={form.changeTasteTags}
        />
        <div className="taste-settings-block__actions">
          <button type="button" className="profile-edit-pill" onClick={() => onRequestTag("TAG")}>
            <Icon name="tag" />
            원하는 태그가 없나요? 태그 제안하기
          </button>
        </div>
      </section>
    </section>
  );
}
