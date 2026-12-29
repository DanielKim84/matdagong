import { useEffect, useState, type ReactNode } from "react";
import { useAppData } from "../../app/AppData";
import { useNotificationDialog } from "../../components/NotificationDialog";
import { clearRegisterDraft, readRegisterDraft } from "../../services/registerDraft";
import { accountIdFromAccessToken } from "../../utils/accessToken";
import { hasPlaceHandoff } from "./recordHandoff";

/**
 * 기록하기를 열 때 쓰다 만 입력(새로고침·탭 닫힘·로그인 만료로 보관한 것, useDraftBackup)이 있으면 이어 쓸지 먼저 묻습니다
 * (2026-12-29 사용자 결정). "이어서 쓰기"나 창을 그냥 닫으면 보관한 입력으로 시작하고(useRestoredDraft), "새로 쓰기"면 지우고 빈 화면으로
 * 시작합니다. 다른 화면이 가게를 넘긴 경우(맛집 상세 · 빠른 저장)는 보관한 입력을 쓰지 않으므로 묻지 않습니다.
 * 물어보는 동안에는 기록 화면을 그리지 않습니다(기록 폼이 처음 그릴 때 보관한 입력을 읽어 가므로).
 */
export default function ResumeDraftGate({
  editPlaceId,
  children,
}: {
  editPlaceId: string | null;
  children: ReactNode;
}) {
  const app = useAppData();
  const { choose } = useNotificationDialog();
  const [draft] = useState(() =>
    hasPlaceHandoff() ? null : readRegisterDraft(accountIdFromAccessToken(app.accessToken), editPlaceId),
  );
  const [isReady, setIsReady] = useState(!draft);

  useEffect(() => {
    if (!draft) return;
    let active = true;
    const { form } = draft;
    const place = form.name || form.selectedPlace?.place_name;
    const summary = [place, form.photos.length ? `사진 ${form.photos.length}장` : ""].filter(Boolean).join(" · ");
    void choose({
      title: "쓰던 기록이 있어요",
      message: summary ? `${summary}\n이어서 쓸까요?` : "이어서 쓸까요?",
      confirmLabel: "이어서 쓰기",
      cancelLabel: "새로 쓰기",
      icon: "pencil",
    }).then((answer) => {
      if (!active) return;
      if (answer === false) clearRegisterDraft();
      setIsReady(true);
    });
    return () => {
      active = false;
    };
  }, [draft, choose]);

  return isReady ? children : <main className="r-screen r-record" aria-busy="true" />;
}
