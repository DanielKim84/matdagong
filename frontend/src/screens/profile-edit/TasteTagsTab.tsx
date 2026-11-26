import { useState } from "react";
import { createPortal } from "react-dom";
import FoodFocusPicker from "../../components/FoodFocusPicker";
import Icon from "../../components/Icon";
import Sheet from "../../components/Sheet";
import TasteTagPicker from "../../components/TasteTagPicker";
import type { TasteTag } from "../../models/community";
import { TASTE_TAG_GROUPS, groupsForFocus, type TasteTagGroup } from "../../models/tasteTags";
import { TasteGroupRows } from "../tasters/TasteGroups";
import EditNotice from "./EditNotice";
import type { ProfileForm } from "./useProfileForm";

/** 피하고 싶은 조건(매장 이용 VISIT)의 최대 수. 태그 사전의 분류 한도를 그대로 씁니다. */
const AVOID_LIMIT = TASTE_TAG_GROUPS.find((group) => group.id === "VISIT")?.limit ?? 5;

/**
 * 취향 태그(보드 15-03 공개 스타일 태그와 15-04 추천 취향을 하나로 합친 화면, #profile-edit/taste)입니다.
 * 내가 좋아해서 다니는 곳의 태그가 곧 추천받을 취향이라, 한 번 고른 취향 태그가 맛객 프로필에 보이고 맛객 취향 %에도 쓰입니다.
 * 지구본 안내 → 작은 분야 칩 줄 → 하트 "취향 태그"(고른 태그를 맛객 프로필과 같은 분류별 줄로 묶은 흰 카드, 고르기는 시트)
 * → 가는 선 → 금지 표시 "피하고 싶은 조건"(나만 보는 매장 이용 조건, 같은 흰 카드)입니다.
 * 분야를 바꿔도 다른 분야 태그는 지우지 않고 숨겨 두었다가, 저장할 때 그 분야 태그만 저장합니다(useProfileForm).
 */
export default function TasteTagsTab({ form, onRequestTag }: { form: ProfileForm; onRequestTag: () => void }) {
  return (
    <section className="settings-panel taste-settings-panel r-soft-chips" aria-label="취향 태그 설정">
      <EditNotice
        icon="globe"
        title="내 취향 태그입니다"
        message="맛객 프로필에 보이고, 나와 입맛이 맞는 맛객을 찾는 데에도 쓰여요. 피하고 싶은 조건은 나만 봐요."
      />
      <FoodFocusPicker label="분야" value={form.tasterFocus} onChange={form.changeTasterFocus} variant="chips" />
      <section className="taste-settings-block" aria-labelledby="taste-like-title">
        <h2 id="taste-like-title" className="taste-section-heading">
          <Icon name="heart" />
          취향 태그
        </h2>
        <p>좋아하는 음식과 분위기를 골라요. 분야에 따라 고를 수 있는 분류가 달라요.</p>
        <PickedTags
          title="취향 태그 고르기"
          options={form.positiveOptions}
          value={form.tasteTags}
          groups={groupsForFocus(form.tasterFocus)}
          onChange={form.changeTasteTags}
          emptyText="아직 고른 취향 태그가 없어요."
          onRequestTag={onRequestTag}
        />
      </section>
      <section className="taste-settings-block" aria-labelledby="taste-avoid-title">
        <h2 id="taste-avoid-title" className="taste-section-heading">
          <Icon name="ban" />
          피하고 싶은 조건 <small>최대 {AVOID_LIMIT}개 · 나만 봐요</small>
        </h2>
        <p>이 조건이 있는 맛집은 내 목록과 지도에서 빼요.</p>
        <PickedTags
          title="피하고 싶은 조건 고르기"
          options={form.avoidOptions}
          value={form.excludedTags}
          groups={["VISIT"]}
          onChange={form.changeExcludedTags}
          emptyText="아직 고른 조건이 없어요."
          onRequestTag={onRequestTag}
        />
      </section>
    </section>
  );
}

/**
 * 고른 태그를 분류별 줄로 묶은 흰 카드(분류 아이콘 · 이름, 그 아래 공용 태그 칩)와 아래 "태그 고르기 · 태그 제안받기" 알약 버튼,
 * 고르기 시트입니다. 시트는 가입 2단계와 같은 # 칩·분류 아이콘(TasteTagPicker hasHash hasIcon)입니다.
 * 매장 이용 조건(VISIT)은 태그가 아니라 # 없이 보입니다(TasteGroupRows가 정함).
 */
function PickedTags({
  title,
  options,
  value,
  groups,
  onChange,
  emptyText,
  onRequestTag,
}: {
  title: string;
  options: TasteTag[];
  value: string[];
  groups: readonly TasteTagGroup[];
  onChange: (next: string[]) => void;
  emptyText: string;
  onRequestTag: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      {value.length ? (
        <div className="taste-settings-picked">
          <TasteGroupRows tags={value} regions={[]} tasteTags={options} />
        </div>
      ) : (
        <p className="r-muted">{emptyText}</p>
      )}
      <div className="taste-settings-block__actions">
        <button type="button" className="profile-edit-pill" onClick={() => setIsOpen(true)}>
          <Icon name="pencil" />
          태그 고르기
        </button>
        <button type="button" className="profile-edit-pill" onClick={onRequestTag}>
          <Icon name="tag" />
          태그 제안받기
        </button>
      </div>
      {/* 프로필 편집처럼 쌓임 순서가 있는 화면 안에서도 시트가 맨 위에 오도록 body에 그립니다(TasteTagPicker와 같음). */}
      {isOpen &&
        createPortal(
          <Sheet title={title} onClose={() => setIsOpen(false)} className="r-taste-picker-sheet">
            <TasteTagPicker
              options={options}
              value={value}
              groups={groups}
              onChange={onChange}
              inline
              hasHash
              hasIcon
            />
            <div className="r-taste-picker-sheet__actions">
              <button type="button" className="r-button r-button--primary" onClick={() => setIsOpen(false)}>
                완료
              </button>
            </div>
          </Sheet>,
          document.body,
        )}
    </>
  );
}
