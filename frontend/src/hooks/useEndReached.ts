import { useEffect, useRef, type RefObject } from "react";

/**
 * 목록 끝 요소(target)가 화면에 들어오면 onReach로 다음 묶음을 붙입니다. 세로 목록 끝의 "더 보기"(components/ListMore)와 피드 스토리
 * 가로 줄의 마지막 링(FeedScreen)이 함께 씁니다. 가로로 넘기는 줄 안의 요소는 줄 밖으로 밀려나 있으면 보이지 않는 것으로 쳐서, 줄을
 * 끝까지 넘겼을 때 붙습니다. 다음 묶음이 붙어 itemCount가 바뀌어도 아직 보이면 또 붙입니다. hasMore가 false면 지켜보지 않습니다.
 */
export function useEndReached(
  target: RefObject<Element | null>,
  hasMore: boolean,
  onReach: () => void,
  itemCount: number,
) {
  const onReachRef = useRef(onReach);
  onReachRef.current = onReach;

  useEffect(() => {
    const element = target.current;
    if (!element || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onReachRef.current();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [target, hasMore, itemCount]);
}
