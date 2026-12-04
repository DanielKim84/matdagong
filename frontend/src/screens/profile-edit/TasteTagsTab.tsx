import FoodFocusPicker from "../../components/FoodFocusPicker";
import Icon from "../../components/Icon";
import TasteTagPicker from "../../components/TasteTagPicker";
import { groupsForFocus } from "../../models/tasteTags";
import type { TagRequestKind } from "../TasteTagRequestScreen";
import EditNotice from "./EditNotice";
import type { ProfileForm } from "./useProfileForm";

/**
 * 취향 태그(#profile-edit/taste, 보드 15-03. 옛 시안의 공개 스타일 태그와 추천 취향을 하나로 합친 화면)입니다.
 * 가입 때 건너뛴 사람이 가장 많이 고치는 곳이라 확인용이 아니라 고르는 화면으로 둡니다:
 * 지구본 안내 → 작은 분야 칩 줄 → 하트 "취향 태그"(분류마다 흰 줄: 분류 아이콘 · 이름 · 고른 태그 · "선택 N/한도" · ›,
 * 줄을 누르면 그 분류 태그를 모두 펼친 시트, 가입 2단계의 "더 고르기"와 같은 TasteTagPicker) → "태그 제안하기"입니다.
 * 나만 보는 피하고 싶은 조건은 공개 취향과 성격이 달라 따로 화면(AvoidTagsTab, #profile-edit/avoid)에 둡니다.
 * 고른 태그는 맛객 프로필에 보이고 맛객 취향 %에도 쓰입니다. 분야를 바꿔도 다른 분야 태그는 지우지 않고 숨겨 두었다가,
 * 저장할 때 그 분야 태그만 저장합니다(useProfileForm).
 */
export default function TasteTagsTab({
  form,
  onRequestTag,
}: {
  form: ProfileForm;
  onRequestTag: (kind: TagRequestKind) => void;
}) {
  return (
    <section className="settings-panel taste-settings-panel" aria-label="취향 태그 설정">
      <EditNotice
        icon="globe"
        title="내 취향 태그입니다"
        message="맛객 프로필에 보이고, 나와 입맛이 맞는 맛객을 찾는 데에도 쓰여요."
      />
      <FoodFocusPicker label="분야" value={form.tasterFocus} onChange={form.changeTasterFocus} variant="chips" />
      <section className="taste-settings-block" aria-labelledby="taste-like-title">
        <h2 id="taste-like-title" className="taste-section-heading">
          {/* 제목 앞 아이콘은 말머리처럼 바탕 없이 색만(공개 프로필 편집의 "취향 태그" 줄과 같은 하트 · 코랄) */}
          <Icon name="heart" className="r-tone--brand" />
          취향 태그
        </h2>
        <p>좋아하는 음식과 분위기를 골라요. 분야에 따라 고를 수 있는 분류가 달라요.</p>
        <TasteTagPicker
          options={form.positiveOptions}
          value={form.tasteTags}
          groups={groupsForFocus(form.tasterFocus)}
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
