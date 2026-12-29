/**
 * 서버가 정해진 수만큼씩 나눠 주는 앱 목록(발견 · 피드 · 스토리 · 내 장소 · 맛객 탭 · 알림함 · 구독 목록 등, 받는 훅은 hooks/useCursorList)의 한 묶음입니다. 서버 ListSlice와 같은 모양으로,
 * nextCursor를 다음 요청의 cursor로 그대로 보내고 null이면 끝입니다(서버가 한 번에 20개, common ListSlice.APP_PAGE_SIZE).
 */
export type CursorPage<T> = { items: T[]; nextCursor: string | null };

/**
 * 이어 받은 묶음을 받아 둔 목록 끝에 붙입니다. 그 사이 새 항목이 앞에 들어와 같은 항목이 다시 오면 한 번만 둡니다.
 */
export function appendPage<T>(shown: CursorPage<T>, next: CursorPage<T>, idOf: (item: T) => string): CursorPage<T> {
  const seen = new Set(shown.items.map(idOf));
  return {
    items: [...shown.items, ...next.items.filter((item) => !seen.has(idOf(item)))],
    nextCursor: next.nextCursor,
  };
}

/**
 * 첫 묶음을 다시 받았을 때(1분마다 새로 읽기 · 바꾼 뒤 맞추기) 이미 이어 받아 둔 뒤쪽을 버리지 않고 붙여, 끝까지 내려 본 목록이
 * 첫 묶음으로 줄어들지 않게 합니다. 새 첫 묶음의 마지막 항목이 받아 둔 목록에 있으면 그 뒤를 그대로 잇고(다음 위치도 받아 둔 것),
 * 없으면(그 사이 새 항목이 한 묶음 넘게 들어옴) 새 첫 묶음부터 다시 시작합니다.
 */
export function mergeFirstPage<T>(
  shown: CursorPage<T>,
  first: CursorPage<T>,
  idOf: (item: T) => string,
): CursorPage<T> {
  const last = first.items.at(-1);
  if (!first.nextCursor || !last) return first;
  const index = shown.items.findIndex((item) => idOf(item) === idOf(last));
  if (index < 0 || index === shown.items.length - 1) return first;
  // 다시 구독해 앞으로 옮긴 구독자처럼 새 첫 묶음에 이미 있는 항목은 뒤쪽에서 뺍니다.
  const fresh = new Set(first.items.map(idOf));
  const rest = shown.items.slice(index + 1).filter((item) => !fresh.has(idOf(item)));
  return { items: [...first.items, ...rest], nextCursor: shown.nextCursor };
}
