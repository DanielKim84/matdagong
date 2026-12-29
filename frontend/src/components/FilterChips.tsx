import type { FoodFocus } from "../models/tasteTags";
import type { IconName } from "./Icon";
import SelectChip from "./SelectChip";

/**
 * 발견과 맛객 탭의 조건 칩 줄이 함께 쓰는 고르기 칩입니다(분야 ▾ · 구독 여부 ▾). 두 탭에서 이름·순서·동작이 같아야 해서 한 곳에 둡니다
 * (2026-12-28 사용자 결정: 발견도 맛객 탭처럼 분야와 구독 여부를 칩 하나씩으로). 기본값(전체)이면 칩에 무엇을 고르는 칩인지("분야",
 * "구독 여부")가 보이고, 고르면 고른 값이 보이며 연한 코랄이 됩니다. action은 목록 맨 아래에 두는 동작 한 줄입니다(맛객 탭 "전체 초기화").
 */

/** 구독 여부 고르기 값입니다(서버 발견 DiscoverScope · 맛객 탭 SubscriptionFilter와 같은 값). */
export type SubscriptionChoice = "ALL" | "SUBSCRIBED" | "UNSUBSCRIBED";

export const FOCUS_OPTIONS: { value: FoodFocus; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "RESTAURANT", label: "식당" },
  { value: "CAFE_DESSERT", label: "카페·디저트" },
];

export const SUBSCRIPTION_OPTIONS: { value: SubscriptionChoice; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "SUBSCRIBED", label: "구독 중" },
  { value: "UNSUBSCRIBED", label: "구독 안 함" },
];

type ChipAction = { label: string; icon: IconName; onPick: () => void };

/** "분야 ▾": 전체 · 식당 · 카페·디저트 */
export function FocusChip({
  focus,
  onChange,
  action,
}: {
  focus: FoodFocus;
  onChange: (focus: FoodFocus) => void;
  action?: ChipAction;
}) {
  return (
    <SelectChip
      label="분야"
      chipLabel={focus === "ALL" ? "분야" : undefined}
      value={focus}
      options={FOCUS_OPTIONS}
      onChange={onChange}
      action={action}
      className={focus !== "ALL" ? "is-on" : ""}
    />
  );
}

/** "구독 여부 ▾": 전체 · 구독 중 · 구독 안 함. 기본값을 "구독"이라 쓰면 구독 중으로 읽혀서 칩에는 "구독 여부"로 둡니다. */
export function SubscriptionChip({
  value,
  onChange,
  action,
}: {
  value: SubscriptionChoice;
  onChange: (value: SubscriptionChoice) => void;
  action?: ChipAction;
}) {
  return (
    <SelectChip
      label="구독 여부"
      chipLabel={value === "ALL" ? "구독 여부" : undefined}
      value={value}
      options={SUBSCRIPTION_OPTIONS}
      onChange={onChange}
      action={action}
      className={value !== "ALL" ? "is-on" : ""}
    />
  );
}
