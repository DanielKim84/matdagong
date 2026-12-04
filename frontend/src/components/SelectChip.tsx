import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Icon, { type IconName } from "./Icon";

/**
 * 누르면 고르기 목록이 펼쳐지는 알약 칩("가까운 곳 ▾", "취향 높은순 ▾", 보드 05-01·04-04)입니다.
 * 휴대폰·PC 기본 고르기 창 대신 앱 모양의 흰 둥근 목록(고른 줄은 코랄 글씨와 체크)을 칩 바로 아래에 띄웁니다.
 * 목록은 body에 그려 가로로 넘기는 칩 줄(overflow)이나 키운 화면(useFitZoom) 안에서도 잘리거나 어긋나지 않습니다.
 * 바깥을 누르거나 Esc를 누르면 닫힙니다. label은 화면 읽기용 이름, icon은 글자 앞 작은 아이콘입니다(보드 13-04 공개 범위).
 * action을 주면 고르기 줄 아래 구분선 뒤에 값이 아닌 동작 한 줄(아이콘 · 글자)을 더 둡니다(내 기록 목록의 "기록 수정").
 * chipLabel은 칩에 고른 값 대신 보일 글자(기본값일 때 "분야"·"활동 지역"처럼 무엇을 고르는 칩인지), 줄의 description은
 * 이름 아래 작은 회색 설명입니다(맛객 활동 지역).
 */
export default function SelectChip<T extends string>({
  label,
  value,
  options,
  onChange,
  icon,
  action,
  chipLabel,
  className = "",
}: {
  label: string;
  value: T;
  options: { value: T; label: string; description?: string }[];
  onChange: (value: T) => void;
  icon?: IconName;
  action?: { label: string; icon: IconName; onPick: () => void };
  chipLabel?: string;
  className?: string;
}) {
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = options.find((option) => option.value === value) ?? options[0];
  const isOpen = menuStyle !== null;

  function open() {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    // 칩 아래에 붙이되, 화면 오른쪽을 넘으면 칩 오른쪽 끝에 맞춥니다. 설명이 붙은 목록은 설명이 두 줄 안에 들도록 넓게 둡니다.
    const hasDescription = options.some((option) => option.description);
    const width = Math.min(Math.max(box.width, hasDescription ? 272 : 168), window.innerWidth - 24);
    const left = Math.min(box.left, window.innerWidth - width - 12);
    setMenuStyle({
      top: box.bottom + 6,
      left: Math.max(12, left),
      ...(hasDescription ? { width } : { minWidth: width }),
    });
  }

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: Event) => {
      const target = event.target as Node | null;
      if (target && (menu.current?.contains(target) || button.current?.contains(target))) return;
      setMenuStyle(null);
    };
    const closeByKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuStyle(null);
      button.current?.focus();
    };
    // 스크롤하면 칩과 목록이 떨어지므로 닫습니다.
    const closeOnScroll = () => setMenuStyle(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeByKey);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    menu.current?.querySelector<HTMLElement>("[aria-selected='true']")?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeByKey);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
    };
  }, [isOpen]);

  function pick(next: T) {
    setMenuStyle(null);
    if (next !== value) onChange(next);
    button.current?.focus();
  }

  return (
    <span className={`r-select-chip ${icon ? "has-icon" : ""} ${className}`}>
      <button
        ref={button}
        type="button"
        className="r-select-chip__button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => (isOpen ? setMenuStyle(null) : open())}
      >
        {icon && <Icon name={icon} />}
        <span>{chipLabel ?? current?.label}</span>
        <Icon name="chevron-down" />
      </button>
      {menuStyle &&
        createPortal(
          <ul ref={menu} id={listId} className="r-select-menu" role="listbox" aria-label={label} style={menuStyle}>
            {options.map((option) => {
              const isOn = option.value === value;
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isOn}
                    className={isOn ? "is-on" : ""}
                    onClick={() => pick(option.value)}
                  >
                    {option.description ? (
                      <span className="r-select-menu__copy">
                        {option.label}
                        <small>{option.description}</small>
                      </span>
                    ) : (
                      option.label
                    )}
                    {isOn && <Icon name="check" />}
                  </button>
                </li>
              );
            })}
            {action && (
              <li className="r-select-menu__action">
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => {
                    setMenuStyle(null);
                    action.onPick();
                  }}
                >
                  <span>
                    <Icon name={action.icon} />
                    {action.label}
                  </span>
                </button>
              </li>
            )}
          </ul>,
          document.body,
        )}
    </span>
  );
}
