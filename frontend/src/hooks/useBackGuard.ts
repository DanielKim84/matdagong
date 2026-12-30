import { useCallback, useEffect, useRef } from "react";

/** history.state에 "뒤로가기 받이 칸"임을 적는 키입니다(단계 기록 hooks/useHistoryStep의 키와 겹치지 않음). */
const GUARD_KEY = "matdagongBackGuard";

/** 받이 칸마다 다른 번호입니다(기록하기 위에 태그 제안처럼 받이 칸이 겹쳐 쌓일 때 맨 위 화면만 뒤로가기를 받게 함). */
let lastGuardId = 0;

/** 지금 이동 기록 칸이 이 화면(id)이 쌓은 받이 칸인지 봅니다. */
function isOnGuard(id: number): boolean {
  return (window.history.state as Record<string, unknown> | null)?.[GUARD_KEY] === id;
}

/** 받이 칸을 쌓고 그 칸의 주소를 돌려줍니다. */
function pushGuard(id: number): string {
  window.history.pushState({ ...(window.history.state ?? {}), [GUARD_KEY]: id }, "");
  return window.location.href;
}

/**
 * 휴대폰·브라우저 뒤로가기를 화면이 먼저 받게 합니다(기록하기 RecordFlow: 앞 단계로 가거나 "그만둘까요?"를 물음).
 * 같은 주소로 받이 칸 하나를 이동 기록에 쌓아 두고, 뒤로가기로 그 칸이 빠지면 다시 쌓은 뒤 onBack을 부릅니다. 주소(해시)는 바뀌지 않아
 * 앱 화면 이동 기록(app/navigation)과 섞이지 않습니다.
 * - 화면을 정말 떠날 때는 leave(then)으로 받이 칸을 먼저 걷어낸 뒤 then(예: back())을 부릅니다. 그러지 않으면 back()이 받이 칸만 걷어내고
 *   화면에 그대로 남습니다.
 * - 저장을 마치고 화면이 내려갈 때(주소는 그대로) 받이 칸이 맨 위에 남아 있으면 걷어냅니다. 다른 주소로 넘어가며 내려갈 때는 건드리지 않습니다.
 * - 화면이 떠 있는 채로 다른 주소로 넘어가는 것(프로필 편집 → 하위 화면 #profile-edit/taste)은 뒤로가기가 아니므로 받지 않습니다.
 *   크롬은 해시 주소로 넘어갈 때도 popstate를 알리기 때문에, 받이 칸을 쌓은 주소로 돌아온 것일 때만 뒤로가기로 봅니다.
 * - 받이 칸을 쓰는 화면 위에 또 받이 칸을 쓰는 화면이 덮여 열리면(기록하기 · 프로필 편집 위 태그 제안, hooks/useDiscardGuard) 뒤로가기는
 *   맨 위 화면만 받습니다. 아래 화면은 자기 받이 칸이 드러났을 뿐이라 그대로 있습니다(받이 칸 번호로 가름).
 */
export function useBackGuard(onBack: () => void) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });
  const afterLeave = useRef<(() => void) | null>(null);
  const isLeaving = useRef(false);
  // 받이 칸을 쌓은 주소(받이 칸이 빠지면 같은 주소의 아래 칸이 드러남)
  const guardUrl = useRef("");
  const guardId = useRef(0);
  if (!guardId.current) guardId.current = ++lastGuardId;
  // 화면이 내려갈 때 받이 칸 걷어내기를 한 박자 늦춘 타이머입니다(아래 정리 함수 설명).
  const pendingRemoval = useRef<number | null>(null);

  useEffect(() => {
    const id = guardId.current;
    // 개발 모드(StrictMode)는 이 효과를 "실행 → 정리 → 다시 실행"으로 두 번 돌립니다. 정리에서 곧바로 history.back()을 부르면 다시 실행 때
    // 쌓은 받이 칸까지 지나쳐 화면 진입 칸으로 가 버려, 열자마자 뒤로가기를 받은 것처럼 화면이 닫혔습니다(2026-12-29 실제 앱에서 발견).
    // 그래서 걷어내기는 한 박자 늦추고, 그 사이 다시 실행되면 취소하고 쌓아 둔 받이 칸을 그대로 씁니다.
    if (pendingRemoval.current !== null) {
      window.clearTimeout(pendingRemoval.current);
      pendingRemoval.current = null;
    }
    guardUrl.current = isOnGuard(id) ? window.location.href : pushGuard(id);
    const onPop = () => {
      if (isLeaving.current) {
        const then = afterLeave.current;
        afterLeave.current = null;
        then?.();
        return;
      }
      // 앞으로 가기로 받이 칸에 돌아온 것은 그대로 둡니다.
      if (isOnGuard(id)) return;
      // 다른 주소로 넘어간 것(하위 화면으로 들어감)은 뒤로가기가 아닙니다.
      if (window.location.href !== guardUrl.current) return;
      guardUrl.current = pushGuard(id);
      onBackRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (isLeaving.current) return;
      pendingRemoval.current = window.setTimeout(() => {
        pendingRemoval.current = null;
        if (isOnGuard(id)) window.history.back();
      }, 0);
    };
  }, []);

  /** 받이 칸을 걷어낸 뒤 then을 부릅니다(받이 칸 위가 아니면 바로 부름). */
  return useCallback((then: () => void) => {
    isLeaving.current = true;
    if (!isOnGuard(guardId.current)) {
      then();
      return;
    }
    afterLeave.current = then;
    window.history.back();
  }, []);
}
