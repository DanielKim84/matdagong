import { useEffect, useRef, useState } from "react";
import { onSessionExpiring } from "../../services/http";
import { clearRegisterDraft, saveRegisterDraft, type RegisterDraftForm } from "../../services/registerDraft";

/**
 * 작성 중인 입력이 있으면 로그인이 만료되거나 화면이 새로고침·닫힘으로 내려갈 때 탭 저장소에 보관해, 다시 열었을 때 이어 쓸 수 있게 합니다.
 * 처음 연 상태와 달라졌는지(isDirty)도 함께 알려 줍니다.
 */
export function useDraftBackup(
  form: RegisterDraftForm,
  { accountId, hasRestoredDraft }: { accountId: string | null; hasRestoredDraft: boolean },
) {
  const [initialSnapshot] = useState(() => JSON.stringify(form));
  const isDirty = JSON.stringify(form) !== initialSnapshot;
  // 로그인 만료 알림은 렌더 밖에서 오므로 최신 입력을 ref로 넘깁니다.
  const latestForm = useRef(form);
  useEffect(() => {
    latestForm.current = form;
  });

  function persistDraft(shouldForce = false) {
    const current = latestForm.current;
    // 처음 연 상태 그대로라면 보관할 입력이 없습니다. 복원한 입력은 수정하지 않았어도 다시 보관합니다.
    if (!shouldForce && !hasRestoredDraft && JSON.stringify(current) === initialSnapshot) return;
    saveRegisterDraft(current, accountId);
  }

  // persistDraft는 ref로 최신 입력을 읽으므로 처음 한 번만 구독해도 됩니다.
  useEffect(() => onSessionExpiring(() => persistDraft()), []);

  // 새로고침·탭 닫기·앱이 뒤로 밀려 내려갈 때도 보관해, 기록하기를 다시 열면 이어 쓸지 묻게 합니다(RecordScreen, 2026-12-29 사용자 결정).
  // 저장을 마쳤거나 스스로 그만둔 입력은 discardDraft로 표시해 보관하지 않습니다.
  const isDiscarded = useRef(false);
  useEffect(() => {
    const keep = () => {
      if (!isDiscarded.current) persistDraft();
    };
    window.addEventListener("pagehide", keep);
    return () => window.removeEventListener("pagehide", keep);
  }, []);

  return {
    isDirty,
    persistDraft,
    /** 저장을 마쳤거나 스스로 그만둔 입력입니다. 이미 보관한 것도 지우고, 화면이 내려갈 때 다시 보관하지 않습니다. */
    discardDraft: () => {
      isDiscarded.current = true;
      clearRegisterDraft();
    },
  };
}
