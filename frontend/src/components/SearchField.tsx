import Icon from "./Icon";

/**
 * 회색 둥근 검색창(ui.css .r-search-field)입니다. 발견 · 지역 선택 · 맛객 탭 · 내 지도 장소 검색 · 기록하기 1단계 · 빠른 저장이 함께 씁니다.
 * 글자가 있으면 오른쪽에 "검색어 지우기"(X)를 두고, 찾는 중(isSearching)에는 그 자리에 "찾고 있어요…"를 둡니다. 치는 대로 찾는 화면은
 * onChange만 쓰고, 엔터로도 찾는 화면은 onSubmit을 줍니다.
 */
export default function SearchField({
  label,
  value,
  onChange,
  placeholder,
  onSubmit,
  onClear,
  isSearching = false,
  className = "",
}: {
  /** 화면 읽기용 이름("맛집 검색") */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** 엔터(휴대폰 자판의 검색)를 눌렀을 때 */
  onSubmit?: () => void;
  /** X를 눌렀을 때. 안 주면 글자만 비웁니다. */
  onClear?: () => void;
  isSearching?: boolean;
  className?: string;
}) {
  return (
    <label className={`r-search-field ${className}`}>
      <Icon name="search" />
      <span className="visually-hidden">{label}</span>
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        enterKeyHint="search"
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !onSubmit) return;
          event.preventDefault();
          onSubmit();
        }}
      />
      {isSearching ? (
        <span className="r-search-field__state" role="status">
          찾고 있어요…
        </span>
      ) : (
        value && (
          <button
            type="button"
            className="r-search-field__clear"
            aria-label="검색어 지우기"
            onClick={() => (onClear ? onClear() : onChange(""))}
          >
            <Icon name="close" />
          </button>
        )
      )}
    </label>
  );
}
