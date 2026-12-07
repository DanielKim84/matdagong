import { useEffect, useRef, useState } from "react";
import { matchesAllWords } from "../../utils/search";
import Icon from "../../components/Icon";

// 목록이 이보다 길면 위에 검색 칸을 보여 줍니다.
const SEARCH_THRESHOLD = 15;

/** 지역 한 단계(시·도, 시·군·구, 읍·면·동)를 고르는 펼침 목록입니다. 바깥을 누르거나 Esc로 닫습니다. */
export default function RegionPicker({
  label,
  value,
  options,
  placeholder,
  isDisabled,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  placeholder: string;
  isDisabled: boolean;
  onChange: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  // 띄어 쓴 단어마다 맞는 지역(utils/search, 다른 검색과 같은 규칙)
  const filteredOptions = options.filter((option) => matchesAllWords([option], query));

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  function select(option: string) {
    onChange(option);
    setIsOpen(false);
  }

  return (
    <div className={`region-picker-field${isOpen ? " is-open" : ""}`} ref={root}>
      <span>{label}</span>
      <button
        type="button"
        className="region-picker-trigger"
        aria-label={`${label} 선택`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={isDisabled}
        onClick={() => {
          setQuery("");
          setIsOpen((current) => !current);
        }}
      >
        <span>{options.find((option) => option === value) ?? placeholder}</span>
        <Icon name="chevron" />
      </button>
      {isOpen && (
        <div className="region-picker-menu" role="listbox" aria-label={label}>
          {options.length > SEARCH_THRESHOLD && (
            <input
              autoFocus
              type="search"
              aria-label={`${label} 검색`}
              placeholder="지역 이름 검색"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          {filteredOptions.length ? (
            filteredOptions.map((option) => (
              <button
                type="button"
                role="option"
                aria-selected={option === value}
                key={option}
                onClick={() => select(option)}
              >
                {option}
                {option === value && <Icon name="check" />}
              </button>
            ))
          ) : (
            // 펼친 목록 안이라 빈 화면 대신 한 줄 안내와 글자 버튼(다른 검색의 "검색어 지우기"와 같은 이름)
            <p className="region-picker__empty">
              검색 결과가 없어요.
              <button type="button" className="r-text-button" onClick={() => setQuery("")}>
                검색어 지우기
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
