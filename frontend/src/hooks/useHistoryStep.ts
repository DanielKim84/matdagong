import { useCallback, useEffect, useRef, useState } from "react";

/**
 * history.state에 단계 번호를 적는 키입니다. 화면 이름(name)을 붙여 단계 화면끼리 서로의 기록을 읽지 않게 합니다.
 * 해시 화면 이동(app/navigation)은 state를 그대로 넘기므로 섞이지 않습니다.
 */
function stepKey(name: string): string {
  return `matdagongStep:${name}`;
}

function stepInState(key: string): number {
  const value = (window.history.state as Record<string, unknown> | null)?.[key];
  return typeof value === "number" ? value : 0;
}

/**
 * 한 화면 안의 단계(소개 쪽, 가입 단계)를 브라우저 이동 기록에 올려, 휴대폰·브라우저 뒤로가기로 앞 단계에 돌아가게 합니다.
 * 주소는 그대로 두고 단계마다 기록 한 칸을 쌓습니다. 화면의 뒤로 버튼도 history.back()을 불러 두 뒤로가기가 같은 길을 갑니다.
 * 첫 단계에서 뒤로가기는 원래대로 앞 화면으로 갑니다. 늘 첫 단계에서 시작하고(새로고침 포함),
 * 가입처럼 앞 단계 입력이 있어야 하는 흐름을 지키려고 앞으로 가기로 건너뛴 단계는 되돌립니다.
 * 끝낼 때는 finish로 쌓은 단계 기록을 되감은 뒤 다음 일을 해, 다음 화면에서 뒤로가기가 빈 단계 기록에 걸리지 않게 합니다.
 * onRestore는 뒤로 가서 단계가 바뀔 때마다 불립니다(앞 단계 오류 문구 지우기 등).
 */
export function useHistoryStep(name: string, lastStep: number, onRestore?: () => void) {
  const key = stepKey(name);
  const [step, setStep] = useState(0);
  // 키 입력처럼 한 번 등록한 처리기에서도 지금 단계를 읽도록 state와 함께 들고 있습니다.
  const stepRef = useRef(0);
  const afterRestore = useRef<(() => void) | null>(null);
  const onRestoreRef = useRef(onRestore);
  useEffect(() => {
    onRestoreRef.current = onRestore;
  });

  useEffect(() => {
    // 새로고침으로 단계 기록 위에서 다시 열렸으면 이 칸을 첫 단계로 맞춥니다.
    const state = window.history.state as Record<string, unknown> | null;
    if (state && key in state) {
      const { [key]: _ignored, ...rest } = state;
      window.history.replaceState(rest, "");
    }
    const restore = () => {
      const next = Math.min(lastStep, stepInState(key));
      if (next > stepRef.current) {
        window.history.go(stepRef.current - next);
        return;
      }
      stepRef.current = next;
      setStep(next);
      onRestoreRef.current?.();
      const then = afterRestore.current;
      afterRestore.current = null;
      then?.();
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [key, lastStep]);

  /**
   * 한 단계 앞(+1, 기록 한 칸 추가) 또는 뒤(-1, 브라우저 뒤로가기와 같음)로 갑니다. 처음·끝을 넘으면 무시합니다.
   * then은 뒤로 간 다음(onRestore 뒤)에 부릅니다(뒤로 보내며 그 단계에 오류 문구 띄우기 등).
   */
  const move = useCallback(
    (delta: 1 | -1, then?: () => void) => {
      const current = stepRef.current;
      if (delta < 0) {
        if (current === 0) return;
        afterRestore.current = then ?? null;
        window.history.back();
        return;
      }
      if (current >= lastStep) return;
      const next = current + 1;
      window.history.pushState({ ...(window.history.state ?? {}), [key]: next }, "");
      stepRef.current = next;
      setStep(next);
    },
    [key, lastStep],
  );

  /** 쌓은 단계 기록을 모두 되감은 뒤 onDone을 부릅니다(첫 단계면 바로 부름). */
  const finish = useCallback((onDone: () => void) => {
    const current = stepRef.current;
    if (current === 0) {
      onDone();
      return;
    }
    afterRestore.current = onDone;
    window.history.go(-current);
  }, []);

  return { step, move, finish };
}
