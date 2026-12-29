import { useCallback, useState } from "react";

/** 앱을 켜 둔 동안만 남는 화면 상태입니다(새로 열거나 로그인하면 비어 있음). 키는 "화면.값" 꼴로 겹치지 않게 짓습니다. */
const kept = new Map<string, unknown>();

/**
 * useState와 같지만, 화면이 내려갔다 다시 떠도(상세·프로필을 다녀오거나 다른 탭에 갔다 와도) 마지막 값으로 시작합니다.
 * 찾던 것을 잃지 않게 하려는 곳에 씁니다(2026-12-29 사용자 결정): 맛객 탭 검색어·칩, 피드 탭, 내 지도 장소 검색.
 * 발견의 검색어는 App이 들고 있어(app/useDiscoverSearch) 이 훅 없이 남고, 지도 자리·필터는 발견 화면이 따로 보관합니다.
 * 앱을 새로 열면 처음 값으로 시작하도록 저장소에 쓰지 않고 메모리에만 둡니다.
 */
export function useKeptState<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial));
  const set = useCallback(
    (next: T) => {
      kept.set(key, next);
      setValue(next);
    },
    [key],
  );
  return [value, set];
}
