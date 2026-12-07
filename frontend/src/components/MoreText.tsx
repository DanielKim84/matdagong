import { useLayoutEffect, useRef, useState } from "react";

/**
 * 긴 글을 정해 둔 줄 수(lines)까지만 보여 주고, 넘치면 "…"와 "더 보기"로 펼치는 문단입니다.
 * 전체 글을 따로 볼 곳이 없는 소개 · 설명 글에 씁니다(맛객 프로필 이름 아래 소개, 2026-12-07). 줄임만 할 글(목록 카드 · 요약처럼
 * 누르면 전체로 가는 곳)은 CSS 줄임(…)을 그대로 씁니다. 모양은 ui.css .r-more-text입니다.
 */
export default function MoreText({
  text,
  lines = 2,
  className = "",
}: {
  text: string;
  lines?: number;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isLong, setIsLong] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element && !isOpen) setIsLong(element.scrollHeight > element.clientHeight + 1);
  }, [text, lines, isOpen]);
  return (
    <>
      <p ref={ref} className={`r-more-text ${isOpen ? "is-open" : ""} ${className}`} style={{ WebkitLineClamp: lines }}>
        {text}
      </p>
      {isLong && !isOpen && (
        <button type="button" className="r-text-button r-more-text__button" onClick={() => setIsOpen(true)}>
          더 보기
        </button>
      )}
    </>
  );
}
