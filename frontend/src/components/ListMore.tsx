import { useRef } from "react";
import { useEndReached } from "../hooks/useEndReached";

/**
 * 목록 끝의 "더 보기"입니다. 문구는 어느 목록이든 "더 보기" 하나입니다(2026-12-04: "맛객 더 보기"·"가게 더 보기"·"기록 더 보기"를 합침). 화면(스크롤하는 시트·하위 화면 안이면 그 영역)에 들어오면 onMore로 다음 묶음을 붙이고(hooks/useEndReached),
 * 자동으로 안 붙는 환경을 위해 누를 수 있는 글자 버튼도 둡니다. 다음 묶음이 붙어 itemCount가 바뀌어도 아직 보이면 또 붙입니다.
 * 서버가 나눠 주는 목록은 hooks/useCursorList, 카카오 가게 목록은 hooks/usePlacePager, 이미 받아 둔 짧은 목록(지역 찾기)은
 * hooks/useListPage와 함께 씁니다. 다음 묶음을 못 받았으면(isFailed) 저절로 다시 받지 않고 "더 불러오지 못했어요 · 다시 불러오기"를 둡니다.
 */
export default function ListMore({
  hasMore,
  onMore,
  itemCount,
  isLoading = false,
  isFailed = false,
  loadingLabel = "더 불러오고 있어요…",
}: {
  hasMore: boolean;
  onMore: () => void;
  itemCount: number;
  isLoading?: boolean;
  /** 다음 묶음 받기가 실패했는지(서버 목록 useCursorList.isMoreFailed · 알림함 · 나를 구독한 사람, 카카오 가게 목록 usePlacePager.isMoreFailed) */
  isFailed?: boolean;
  loadingLabel?: string;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEndReached(end, hasMore && !isFailed, onMore, itemCount);

  if (!hasMore) return null;
  return (
    <div ref={end} className="r-list-more">
      {isFailed && !isLoading && <span role="alert">더 불러오지 못했어요.</span>}
      <button type="button" className="r-text-button" disabled={isLoading} onClick={onMore}>
        {isLoading ? loadingLabel : isFailed ? "다시 불러오기" : "더 보기"}
      </button>
    </div>
  );
}
