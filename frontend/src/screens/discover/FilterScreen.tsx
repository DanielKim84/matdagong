import { useState, type ReactNode } from "react";
import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import { HashMark } from "../../components/HashTag";
import Icon from "../../components/Icon";
import SubScreen from "../../components/SubScreen";
import type { VisitCondition } from "../../models/place";
import { TASTE_TAG_GROUP_LABELS, type TasteTagGroup } from "../../models/tasteTags";
import { DEFAULT_FILTERS, SCOPE_OPTIONS, type DiscoverFilters } from "./discoverModel";

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/**
 * 조건 묶음 하나: 굵은 제목과 그 아래 칩(보드 05-03). 태그 분류 묶음(음식 종류 · 취향 태그 · 매장 이용)은 제목 앞에
 * 태그 고르기와 같은 분류 색 원 아이콘(group)을 둡니다.
 */
function FilterGroup({ title, group, children }: { title: string; group?: TasteTagGroup; children: ReactNode }) {
  return (
    <fieldset className="r-discover-filter__group">
      <legend className="r-discover-filter__legend">
        {group && <GroupIcon look={tagGroupLook(group)} />}
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/** 고르는 칩 하나. 태그(음식 종류·취향·매장 이용)면 hasHash로 앞에 코랄 #(태그 고르기 칩과 같음)을 붙이고, 맛객 관계처럼 태그가 아닌 칩은 # 없이 둡니다. */
function FilterChip({
  label,
  isOn,
  onToggle,
  hasHash = false,
}: {
  label: string;
  isOn: boolean;
  onToggle: () => void;
  hasHash?: boolean;
}) {
  return (
    <button type="button" className={`r-chip ${isOn ? "is-on" : ""}`} aria-pressed={isOn} onClick={onToggle}>
      {hasHash && <HashMark />}
      {label}
    </button>
  );
}

/**
 * 발견 지도의 필터(보드 05-03, 전체 화면): 위 오른쪽 "초기화", 맛객 관계(전체 · 구독 · 구독 안 함)와 "선택한 조건이 모두 맞는 곳" 안내,
 * 음식 종류 · 취향 태그 묶음(여행·나들이 · 뷰·분위기) · 매장 이용 칩, 아래 "적용하기"입니다.
 * 고르는 동안은 이 화면 안에서만 바꾸고, 적용하기를 눌러야 지도와 목록에 반영합니다.
 */
export default function FilterScreen({
  initial,
  cuisineOptions,
  tagSections,
  conditionOptions,
  onApply,
  onClose,
}: {
  initial: DiscoverFilters;
  cuisineOptions: string[];
  /** 취향 태그 묶음(여행·나들이·뷰·분위기). 태그는 지금 받은 장소들에서 많이 쓰인 순입니다. */
  tagSections: { group: TasteTagGroup; tags: string[] }[];
  /** 매장 이용 칩: 태그 사전의 찾아가는 이유가 될 수 있는 것(discoverModel filterConditionsOf) */
  conditionOptions: VisitCondition[];
  onApply: (filters: DiscoverFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const isDefault = JSON.stringify(draft) === JSON.stringify(DEFAULT_FILTERS);

  return (
    <SubScreen
      title="필터"
      onClose={onClose}
      className="r-discover-filter"
      right={
        <button
          type="button"
          className="r-subscreen__action"
          disabled={isDefault}
          onClick={() => setDraft(DEFAULT_FILTERS)}
        >
          초기화
        </button>
      }
      footer={
        <button type="button" className="r-button r-button--primary" onClick={() => onApply(draft)}>
          적용하기
        </button>
      }
    >
      <FilterGroup title="맛객 관계">
        <div className="r-discover-filter__scope">
          {SCOPE_OPTIONS.map((option) => (
            <FilterChip
              key={option.value}
              label={option.sheetLabel}
              isOn={draft.scope === option.value}
              onToggle={() => setDraft({ ...draft, scope: option.value })}
            />
          ))}
        </div>
        <p className="r-discover-filter__note">
          <Icon name="info" />
          선택한 조건이 모두 맞는 곳을 보여줘요.
        </p>
      </FilterGroup>

      {cuisineOptions.length > 0 && (
        <FilterGroup title="음식 종류" group="CUISINE">
          <div className="r-chips r-chips--wrap">
            {cuisineOptions.map((cuisine) => (
              <FilterChip
                key={cuisine}
                label={cuisine}
                hasHash
                isOn={draft.cuisine === cuisine}
                onToggle={() => setDraft({ ...draft, cuisine: draft.cuisine === cuisine ? "" : cuisine })}
              />
            ))}
          </div>
        </FilterGroup>
      )}

      {tagSections.map((section) => (
        <FilterGroup key={section.group} title={TASTE_TAG_GROUP_LABELS[section.group]} group={section.group}>
          <div className="r-chips r-chips--wrap" role="group" aria-label={TASTE_TAG_GROUP_LABELS[section.group]}>
            {section.tags.map((tag) => (
              <FilterChip
                key={tag}
                label={tag}
                hasHash
                isOn={draft.tags.includes(tag)}
                onToggle={() => setDraft({ ...draft, tags: toggleItem(draft.tags, tag) })}
              />
            ))}
          </div>
        </FilterGroup>
      ))}

      <FilterGroup title="매장 이용" group="VISIT">
        <div className="r-chips r-chips--wrap" role="group" aria-label="매장 이용">
          {conditionOptions.map((condition) => (
            <FilterChip
              key={condition}
              label={condition}
              hasHash
              isOn={draft.conditions.includes(condition)}
              onToggle={() => setDraft({ ...draft, conditions: toggleItem(draft.conditions, condition) })}
            />
          ))}
        </div>
      </FilterGroup>
    </SubScreen>
  );
}
