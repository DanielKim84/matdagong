import { useId } from "react";
import type { FoodFocus } from "../models/community";
import GroupIcon, { type GroupLook, type GroupTone } from "./GroupIcon";
import Icon, { type IconName } from "./Icon";

/** 찾는 분야 세 가지입니다(가입 취향 단계와 프로필 편집이 이 부품으로 함께 고름). */
/**
 * 아이콘 색은 취향 태그 분류와 같은 뜻 색입니다(GroupIcon: 음식 종류 노랑 포크 · 카페·디저트 흙빛 컵).
 * 가입 카드(icons)는 바탕 없이 색만이고 "둘 다"는 포크와 컵을 나란히 둡니다(보드 04-03).
 * 칩 줄(chip)은 작은 색 원 하나이고 "둘 다"는 식당·카페를 아우르는 가게 아이콘 하나입니다(2026-12-04: 두 아이콘을 한 원에 넣으면 어색했음).
 */
const FOOD_FOCUS_OPTIONS: {
  value: FoodFocus;
  label: string;
  icons: { name: IconName; tone: GroupTone }[];
  chip: GroupLook;
}[] = [
  {
    value: "RESTAURANT",
    label: "식당",
    icons: [{ name: "fork", tone: "amber" }],
    chip: { icon: "fork", tone: "amber" },
  },
  {
    value: "CAFE_DESSERT",
    label: "카페",
    icons: [{ name: "coffee", tone: "clay" }],
    chip: { icon: "coffee", tone: "clay" },
  },
  {
    value: "BOTH",
    label: "둘 다",
    icons: [
      { name: "fork", tone: "amber" },
      { name: "coffee", tone: "clay" },
    ],
    chip: { icon: "store", tone: "amber" },
  },
];

/**
 * 세 분야를 한눈에 비교하고 키보드로도 고를 수 있는 아이콘 라디오 카드입니다(가입 2단계 보드 04-03).
 * chips면 왼쪽 이름표와 한 줄 칩으로 작게 그립니다(프로필 편집 취향 태그 15-03은 태그 위에 작게 둠).
 */
export default function FoodFocusPicker({
  label,
  value,
  onChange,
  variant = "cards",
}: {
  label: string;
  value: FoodFocus;
  onChange: (focus: FoodFocus) => void;
  variant?: "cards" | "chips";
}) {
  const name = useId();
  if (variant === "chips") {
    return (
      <div className="food-focus-chips">
        <span aria-hidden="true">{label}</span>
        <div className="r-chips" role="radiogroup" aria-label={label}>
          {FOOD_FOCUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={value === option.value}
              className={`r-chip ${value === option.value ? "is-on" : ""}`}
              onClick={() => onChange(option.value)}
            >
              <GroupIcon look={option.chip} />
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <fieldset className="food-focus-picker">
      <legend>{label}</legend>
      <div>
        {FOOD_FOCUS_OPTIONS.map((option) => (
          <label key={option.value}>
            <input
              className="visually-hidden"
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.icons.map((icon) => (
                <Icon key={icon.name} name={icon.name} className={`r-tone--${icon.tone}`} />
              ))}
              <b>{option.label}</b>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
