import type { IconName } from "../../components/Icon";
import SelectChip from "../../components/SelectChip";
import { regionLabel } from "../../models/region";
import type { TasterFocusFilter, TasterScope } from "../../models/community";
import { NEARBY_RADIUS_KM } from "./tasterData";
import type { OnDemandLocation } from "./useOnDemandLocation";

const FOCUS_OPTIONS: { value: TasterFocusFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "RESTAURANT", label: "식당" },
  { value: "CAFE_DESSERT", label: "카페·디저트" },
];

const SCOPE_LABELS: Record<TasterScope, string> = {
  ALL: "전체 지역",
  NEARBY: "내 주변",
  MY_AREA: "내 지역",
  TRAVEL: "여행·드라이브",
};

/** 지역 고르기 목록에서 이름 아래 붙이는 한 줄 설명입니다. */
function scopeDescription(scope: TasterScope, myArea: string | null): string {
  if (scope === "NEARBY") return `지금 위치 ${NEARBY_RADIUS_KM}km 안에 기록을 남긴 맛객`;
  if (scope === "MY_AREA") return myArea ? `${myArea}에서 활동하는 맛객` : "프로필에 동네를 등록하면 볼 수 있어요";
  if (scope === "TRAVEL") return "여기저기 다니며 기록하는 맛객";
  return "지역 상관없이 모든 맛객";
}

/*
 * 맛객 탭 조건 칩(보드 08-01)은 추천 ▾ · 분야 ▾ · 활동 지역 ▾ · 구독 여부 ▾ 넷 다 같은 고르기 칩(SelectChip)입니다:
 * 누르면 칩 바로 아래에 목록이 펼쳐집니다(2026-12-04 사용자 요청: 분야·지역만 아래에서 올라오는 시트라 같은 조건 줄인데 동작이 달랐음).
 * 기본값이 아니면 칩이 연한 코랄입니다. 아래 맛객 목록이 이 조건을 따릅니다. action은 목록 맨 아래 "전체 초기화" 줄입니다(TastersScreen).
 */

type ResetAction = { label: string; icon: IconName; onPick: () => void };

/** "분야 ▾": 전체 · 식당 · 카페·디저트. 전체면 칩에 "분야", 아니면 고른 분야가 보입니다. */
export function TasterFocusChip({
  focus,
  onFocusChange,
  action,
}: {
  focus: TasterFocusFilter;
  onFocusChange: (focus: TasterFocusFilter) => void;
  action?: ResetAction;
}) {
  return (
    <SelectChip
      label="분야"
      chipLabel={focus === "ALL" ? "분야" : undefined}
      value={focus}
      options={FOCUS_OPTIONS}
      onChange={onFocusChange}
      action={action}
      className={focus !== "ALL" ? "is-on" : ""}
    />
  );
}

/**
 * "활동 지역 ▾": 전체 지역 · 내 주변 · 내 지역 · 여행·드라이브(여행 맛객이 있을 때만), 줄마다 한 줄 설명.
 * 내 주변은 지금 위치(회사 등), 내 지역은 프로필에 등록한 내 활동 지역(집 등)이라 둘을 따로 둡니다. 내 주변을 고르면 그때 위치를 묻습니다.
 */
export function TasterRegionChip({
  scope,
  onScopeChange,
  location,
  myArea,
  myAreas,
  hasTravel,
  action,
}: {
  scope: TasterScope;
  onScopeChange: (scope: TasterScope) => void;
  location: OnDemandLocation;
  myArea: string | null;
  /** 내 활동 지역 목록(맛객 탭이 넘김). 이름표 글자(myArea)를 쪼개 세지 않고 이 목록으로 "○○ 외 N"을 만듭니다. */
  myAreas: string[];
  hasTravel: boolean;
  action?: ResetAction;
}) {
  const options = (Object.keys(SCOPE_LABELS) as TasterScope[])
    .filter((value) => value !== "TRAVEL" || hasTravel)
    .map((value) => ({ value, label: SCOPE_LABELS[value], description: scopeDescription(value, myArea) }));
  // 내 지역은 "마포구"처럼 동네 이름으로 보여 줘 어느 지역인지 바로 알 수 있게 합니다. 여러 곳이면 "마포구 외 1"입니다.
  const chipLabel =
    scope === "MY_AREA" && myArea
      ? myAreas.length > 1
        ? `${regionLabel(myAreas[0])} 외 ${myAreas.length - 1}`
        : myArea
      : scope === "ALL"
        ? "활동 지역"
        : undefined;

  return (
    <SelectChip
      label="활동 지역"
      chipLabel={chipLabel}
      value={scope}
      options={options}
      onChange={(next) => {
        onScopeChange(next);
        if (next === "NEARBY") location.ensure();
      }}
      action={action}
      className={scope !== "ALL" ? "is-on" : ""}
    />
  );
}
