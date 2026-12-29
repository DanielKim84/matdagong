import { useEffect, useState, type ReactNode } from "react";
import { FOCUS_OPTIONS, SUBSCRIPTION_OPTIONS } from "../../components/FilterChips";
import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import { HashMark } from "../../components/HashTag";
import Icon from "../../components/Icon";
import SubScreen from "../../components/SubScreen";
import type { TasteTag } from "../../models/community";
import { TASTE_TAG_GROUP_LABELS, type TasteTagGroup } from "../../models/tasteTags";
import {
  DEFAULT_FILTERS,
  KIND_TAG_GROUPS,
  VIEW_RADIUS_OPTIONS,
  withFocus,
  type DiscoverFilters,
  type ViewRadius,
} from "./discoverModel";

/** 칩을 누른 뒤 이만큼(ms) 멈추면 맞는 곳의 수를 묻습니다. */
const COUNT_DEBOUNCE_MS = 250;

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/**
 * 조건 묶음 하나: 굵은 제목과 그 아래 칩(보드 05-03). 태그 분류 묶음(음식 종류 · 카페 종류 · 취향 태그 · 매장 이용)은 제목 앞에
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

/** 고르는 칩 하나. 태그(음식 종류·취향·매장 이용)면 hasHash로 앞에 코랄 #(태그 고르기 칩과 같음)을 붙이고, 구독 여부·분야처럼 태그가 아닌 칩은 # 없이 둡니다. */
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
 * 발견 지도의 필터(보드 05-03, 전체 화면): 위 오른쪽 "초기화", 구독 여부(전체 · 구독 중 · 구독 안 함)와 분야(전체 · 식당 · 카페·디저트),
 * "선택한 조건이 모두 맞는 곳" 안내, 종류 태그(분야가 식당이면 음식 종류, 카페·디저트면 카페 종류, 전체면 둘 다) · 취향 태그 묶음
 * (여행·나들이 · 뷰·분위기 · 누구와·언제) · 매장 이용 칩, 아래 "적용하기"입니다. 구독 여부와 분야는 발견 칩 줄의 두 칩과 같은 값입니다.
 * 고르는 동안은 이 화면 안에서만 바꾸고, 아래 버튼을 눌러야 지도와 목록에 반영합니다. 아래 버튼은 지금 고른 조건에 맞는 곳의 수를
 * "N곳 보기"로 보여 주고, 맞는 곳이 없으면 "맞는 곳이 없어요"로 바뀌어 눌리지 않습니다(2026-12-28: 보드 적용 전 필터 시트에 있던
 * 결과 수를 되살림, 보드 05-03은 "적용하기"). 수를 아직 못 받았거나 받지 못하면 "적용하기"로 둡니다.
 * 맨 위 "내 위치에서 보기"(보드에 없는 칸, 2026-12-28: 보드 적용 전 반경 고르기를 되살림)는 조건이 아니라 지도 범위입니다: 거리를
 * 고르고 적용하면 내 위치를 가운데 두고 그 거리가 꼭 차게 지도를 한 번 맞춥니다(고른 것을 다시 누르면 풀림, 열 때마다 고르지 않은
 * 상태). 거리를 고른 동안에는 아래 버튼의 수도 적용하면 보이게 될 범위로 셉니다(countMatches의 radius).
 * 내 위치를 모르면(권한 꺼짐) 칩 대신 위치를 켜라는 안내만 둡니다.
 */
export default function FilterScreen({
  initial,
  tasteTags,
  tagSections,
  conditionOptions,
  countMatches,
  hasPosition,
  onApply,
  onClose,
}: {
  initial: DiscoverFilters;
  /** 태그 사전. 종류 태그 묶음(음식 종류 · 카페 종류)을 분야에 맞춰 보여 주고, 분야를 바꾸면 안 보이게 된 종류 태그를 푸는 데 씁니다. */
  tasteTags: TasteTag[];
  /** 취향 태그 묶음(여행·나들이 · 뷰·분위기 · 누구와·언제). 태그는 관리자 "태그 관리"에서 정한 순서입니다. */
  tagSections: { group: TasteTagGroup; tags: string[] }[];
  /** 매장 이용 칩: 태그 사전의 찾아가는 이유가 될 수 있는 것(discoverModel filterConditionsOf) */
  conditionOptions: string[];
  /**
   * 그 조건에 맞는 곳의 수(지금 지도에 보이는 범위·검색어 기준, 목록의 "N곳"과 같은 수). radius를 골랐으면 그 거리로 지도를 맞춘
   * 뒤 보이게 될 범위로 셉니다. 지도를 아직 모르면 null
   */
  countMatches: (filters: DiscoverFilters, radius: ViewRadius | null, signal: AbortSignal) => Promise<number | null>;
  /** 내 위치를 아는지(위치 권한). 모르면 "내 위치에서 보기" 칩을 두지 않습니다. */
  hasPosition: boolean;
  /** radius는 "내 위치에서 보기"에서 고른 거리(고르지 않았으면 null). 지도 범위만 맞춥니다. */
  onApply: (filters: DiscoverFilters, radius: ViewRadius | null) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [radius, setRadius] = useState<ViewRadius | null>(null);
  const draftKey = JSON.stringify(draft);
  // 수를 센 조건을 가리는 열쇠입니다(조건 + 고른 거리).
  const countKey = `${draftKey}|${radius ?? ""}`;
  const isDefault = draftKey === JSON.stringify(DEFAULT_FILTERS);
  // 고른 조건에 맞는 수입니다. 칩을 잇달아 누르는 동안 요청이 쏟아지지 않게 잠깐 멈춘 뒤 묻고, 새 수가 오기 전에는 앞 수를 그대로
  // 보여 줍니다(글자가 깜박이지 않게). 다만 앞 조건이 0곳이었어도 새 수가 오기 전에는 버튼을 막지 않습니다.
  const [counted, setCounted] = useState<{ key: string; total: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      countMatches(JSON.parse(draftKey) as DiscoverFilters, radius, controller.signal)
        .then((total) => setCounted(total === null ? null : { key: countKey, total }))
        .catch(() => {
          if (!controller.signal.aborted) setCounted(null);
        });
    }, COUNT_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [draftKey, radius, countKey, countMatches]);
  const isEmptyResult = counted?.key === countKey && counted.total === 0;
  const applyLabel = !counted ? "적용하기" : counted.total > 0 ? `${counted.total}곳 보기` : "맞는 곳이 없어요";
  // 종류 태그는 취향 설정·기록하기와 같은 사전 순서를 씁니다(장소 제공처의 세부 분류는 필터로 노출하지 않음). 관리자가 숨긴 태그는
  // 새로 고를 수 없는 태그라 두지 않습니다(TasteTagPicker와 같은 기준).
  const kindSections = KIND_TAG_GROUPS[draft.focus]
    .map((group) => ({
      group,
      tags: tasteTags.filter((tag) => tag.tagGroup === group && !tag.hidden).map((tag) => tag.name),
    }))
    .filter((section) => section.tags.length > 0);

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
        <button
          type="button"
          className="r-button r-button--primary"
          disabled={isEmptyResult}
          onClick={() => onApply(draft, radius)}
        >
          {applyLabel}
        </button>
      }
    >
      <FilterGroup title="내 위치에서 보기">
        {hasPosition ? (
          <>
            <div className="r-discover-filter__scope r-discover-filter__scope--four">
              {VIEW_RADIUS_OPTIONS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  isOn={radius === option.value}
                  onToggle={() => setRadius(radius === option.value ? null : option.value)}
                />
              ))}
            </div>
            <p className="r-discover-filter__note">
              <Icon name="info" />
              고른 거리가 꼭 차게 지도를 맞춰요. 맛집을 거르지는 않아요.
            </p>
          </>
        ) : (
          <p className="r-discover-filter__note r-discover-filter__note--only">
            <Icon name="info" />
            위치 권한을 켜면 내 위치에서 거리를 골라 지도를 맞출 수 있어요.
          </p>
        )}
      </FilterGroup>

      <FilterGroup title="구독 여부">
        <div className="r-discover-filter__scope">
          {SUBSCRIPTION_OPTIONS.map((option) => (
            <FilterChip
              key={option.value}
              label={option.label}
              isOn={draft.scope === option.value}
              onToggle={() => setDraft({ ...draft, scope: option.value })}
            />
          ))}
        </div>
      </FilterGroup>

      <FilterGroup title="분야">
        <div className="r-discover-filter__scope">
          {FOCUS_OPTIONS.map((option) => (
            <FilterChip
              key={option.value}
              label={option.label}
              isOn={draft.focus === option.value}
              onToggle={() => setDraft(withFocus(draft, option.value, tasteTags))}
            />
          ))}
        </div>
        <p className="r-discover-filter__note">
          <Icon name="info" />
          선택한 조건이 모두 맞는 곳을 보여줘요. 음식·카페 종류는 고른 것 중 하나만 맞아도 돼요.
        </p>
      </FilterGroup>

      {kindSections.map((section) => (
        <FilterGroup key={section.group} title={TASTE_TAG_GROUP_LABELS[section.group]} group={section.group}>
          <div className="r-chips r-chips--wrap" role="group" aria-label={TASTE_TAG_GROUP_LABELS[section.group]}>
            {section.tags.map((tag) => (
              <FilterChip
                key={tag}
                label={tag}
                hasHash
                isOn={draft.cuisines.includes(tag)}
                onToggle={() => setDraft({ ...draft, cuisines: toggleItem(draft.cuisines, tag) })}
              />
            ))}
          </div>
        </FilterGroup>
      ))}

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
