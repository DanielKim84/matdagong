import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { useGuest } from "../../app/guestAccess";
import { back } from "../../app/navigation";
import { useNotificationDialog } from "../../components/NotificationDialog";
import { errorMessage } from "../../utils/errorMessage";

/**
 * 맛객 프로필 아래 "차단하기" 글자 버튼입니다(신고하기 왼쪽, 같은 회색 밑줄 글자). 누르면 무엇이 달라지는지 확인창으로 먼저 알리고,
 * 차단하면 그 맛객의 프로필이 더는 열리지 않으므로 앞 화면으로 돌아갑니다. 차단은 설정의 "차단한 맛객"(BlockedTastersScreen)에서 풉니다.
 * 차단한 사람에게만 적용되고 차단당한 맛객에게는 알리지 않습니다(서버 TasterBlockService, 2026-12-29 사용자 결정).
 */
export default function TasterBlockButton({ tasterId, tasterName }: { tasterId: string; tasterName: string }) {
  const app = useAppData();
  const guest = useGuest();
  const { confirm } = useNotificationDialog();
  const [isBlocking, setIsBlocking] = useState(false);

  async function block() {
    // 로그인 없이 보기에서는 차단 대신 가입 안내 시트를 엽니다(신고하기와 같음, app/GuestApp).
    if (guest) {
      guest.openJoin();
      return;
    }
    const isConfirmed = await confirm({
      title: `${tasterName}님을 차단할까요?`,
      message:
        "이 맛객과 기록이 내 발견·피드·맛객 목록에서 빠지고, 서로의 구독이 끊겨요. 이 맛객은 나를 다시 구독할 수 없어요. 설정의 ‘차단한 맛객’에서 풀 수 있어요.",
      confirmLabel: "차단하기",
      tone: "warning",
      icon: "ban",
    });
    if (!isConfirmed || isBlocking) return;
    setIsBlocking(true);
    try {
      await app.actions.setTasterBlocked(tasterId, true);
    } catch (cause) {
      setIsBlocking(false);
      app.actions.notify({ kind: "error", title: "차단하지 못했어요", message: errorMessage(cause, "") });
      return;
    }
    app.actions.notify({
      kind: "success",
      title: "차단했어요",
      message: "설정의 ‘차단한 맛객’에서 풀 수 있어요.",
    });
    back("tasters");
  }

  return (
    <button
      type="button"
      className="r-text-button r-report-button"
      disabled={isBlocking}
      onClick={() => void block()}
      aria-label={`${tasterName} 차단하기`}
    >
      차단하기
    </button>
  );
}
