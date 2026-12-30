import { useCallback, useRef } from "react";
import { useNotificationDialog } from "../components/NotificationDialog";
import { useBackGuard } from "./useBackGuard";

/**
 * 글을 쓰다 닫을 때 한 번 묻는 보호입니다(이의 신청 · 가게 정보 제보 · 태그 제안 · 맛객 신고). 기록하기 "기록을 그만둘까요?"·프로필 편집
 * "저장하지 않고 나갈까요?"와 같은 확인 창이고(같은 노란 느낌표 · "취소 / 그만둘게요"), 쓴 글이 있을 때만(isDirty) 묻습니다.
 * 휴대폰·브라우저 뒤로가기도 화면의 닫기와 같은 길을 갑니다(hooks/useBackGuard — 이 화면들은 주소를 바꾸지 않고 덮여 열려, 받이 칸이
 * 없으면 뒤로가기가 아래 화면까지 떠나 버림).
 * - close: 닫기 · 뒤로 버튼에 답니다. 쓴 글이 있으면 묻고, 그만둔다고 하면 닫습니다.
 * - confirmDiscard: 닫아도 되는지만 묻습니다(components/Sheet의 closeGuard: 바깥 누르기 · 끌어 내리기 · Esc가 내려가기 전에 물음).
 * - finish: 묻지 않고 닫습니다(보낸 뒤, 또는 confirmDiscard로 이미 물은 뒤). 받이 칸을 걷어낸 다음 onClose(또는 넘긴 then)를 부릅니다.
 */
export function useDiscardGuard(isDirty: boolean, onClose: () => void, title: string) {
  const { confirm } = useNotificationDialog();
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const confirmDiscard = useCallback(
    async () =>
      !dirtyRef.current ||
      (await confirm({
        title,
        message: "쓰던 내용이 사라져요.",
        confirmLabel: "그만둘게요",
        tone: "warning",
        icon: "close",
      })),
    [confirm, title],
  );

  const leave = useBackGuard(() => void close());
  const finish = useCallback((then?: () => void) => leave(then ?? (() => closeRef.current())), [leave]);

  async function close() {
    if (await confirmDiscard()) finish();
  }

  return { close: () => void close(), confirmDiscard, finish };
}
