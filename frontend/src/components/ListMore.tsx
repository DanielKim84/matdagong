import { useEffect, useRef } from "react";

/**
 * 목록 끝의 "더 보기"입니다. 문구는 어느 목록이든 "더 보기" 하나입니다(2026-12-04: "맛객 더 보기"·"가게 더 보기"·"기록 더 보기"를 합침). 화면(스크롤하는 시트·하위 화면 안이면 그 영역)에 들어오면 onMore로 다음 묶음을 붙이고,
 * 자동으로 안 붙는 환경을 위해 누를 수 있는 글자 버튼도 둡니다. 다음 묶음이 붙어 itemCount가 바뀌어도 아직 보이면 또 붙입니다.
 * 이미 받아 둔 목록은 hooks/useListPage, 서버에서 이어 받는 카카오 가게 목록은 hooks/usePlacePager와 함께 씁니다.
 */
export default function ListMore({
  hasMore,
  onMore,
  itemCount,
  label = "더 보기",
  isLoading = false,
  loadingLabel = "더 불러오고 있어요…",
}: {
  hasMore: boolean;
  onMore: () => void;
  itemCount: number;
  label?: string;
  isLoading?: boolean;
  loadingLabel?: string;
}) {
  const end = useRef<HTMLDivElement>(null);
  const onMoreRef = useRef(onMore);
  onMoreRef.current = onMore;

  useEffect(() => {
    const target = end.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onMoreRef.current();
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, itemCount]);

  if (!hasMore) return null;
  return (
    <div ref={end} className="r-list-more">
      <button type="button" className="r-text-button" disabled={isLoading} onClick={onMore}>
        {isLoading ? loadingLabel : label}
      </button>
    </div>
  );
}
