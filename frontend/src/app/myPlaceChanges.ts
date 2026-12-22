import { useEffect, useRef } from "react";

/**
 * 내 장소 한 곳이 바뀌었음을 앱 안에 알리는 길입니다(2026-12-22 점검 7번). 그동안은 하트·기록·빠른 저장 같은 활동이 끝날 때마다 내 기록·
 * 하트·다녀온 곳·별로였던 곳·최근 본 곳을 모두 다시 받았는데, 이제 바뀐 한 곳만 알립니다.
 * - marks: 표시용 ID 묶음(app/useMyPlaces)에 바로 반영할 바뀐 표시입니다(true면 넣고 false면 뺌, 없는 칸은 그대로).
 * - 열려 있는 내 장소 목록(screens/me/useMyPlaceList)은 그 한 곳만 서버에 다시 물어 그 줄과 수를 고치고, 나 탭 수·내 지도 핀은 수와 핀만
 *   다시 받습니다.
 */
export type MarkPatch = Partial<Record<"liked" | "visited" | "disliked" | "recorded", boolean>>;
export type MyPlaceChange = { placeId: string; marks: MarkPatch };

const MY_PLACE_CHANGED_EVENT = "matdagong:my-place-changed";

/** 그 장소가 바뀌었다고 알립니다. 서버에 저장이 끝난 뒤 부릅니다. */
export function notifyMyPlaceChanged(placeId: string, marks: MarkPatch = {}) {
  window.dispatchEvent(new CustomEvent<MyPlaceChange>(MY_PLACE_CHANGED_EVENT, { detail: { placeId, marks } }));
}

/** 내 장소가 바뀔 때마다 handler를 부릅니다. handler는 그릴 때마다 새로 만들어도 됩니다(마지막 것을 부름). */
export function useMyPlaceChanged(handler: (change: MyPlaceChange) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    const listener = (event: Event) => handlerRef.current((event as CustomEvent<MyPlaceChange>).detail);
    window.addEventListener(MY_PLACE_CHANGED_EVENT, listener);
    return () => window.removeEventListener(MY_PLACE_CHANGED_EVENT, listener);
  }, []);
}
