import { useEffect, useState } from "react";
import { clearRegisterDraft, readRegisterDraft } from "../../services/registerDraft";
import { hasPlaceHandoff } from "./recordHandoff";

const RESTORED_WITHOUT_PHOTOS_NOTICE =
  "쓰던 내용을 되살렸어요. 저장 공간이 부족해 새로 추가한 사진은 되살리지 못했어요. 사진을 다시 추가해 주세요.";

/**
 * 보관해 둔 입력(로그인 만료 · 새로고침 · 탭 닫힘, useDraftBackup)은 같은 계정·같은 등록 대상일 때 한 번만 복원합니다.
 * 이어 쓸지는 화면을 열 때 먼저 물었으므로(ResumeDraftGate) 여기서는 사진을 되살리지 못했을 때만 안내합니다.
 * 다른 화면이 새 장소를 넘겼으면 복원하지 않습니다.
 */
export function useRestoredDraft({ accountId, editPlaceId }: { accountId: string | null; editPlaceId: string | null }) {
  const [restoredDraft] = useState(() => (hasPlaceHandoff() ? null : readRegisterDraft(accountId, editPlaceId)));
  const [draftNotice, setDraftNotice] = useState<string | null>(() =>
    restoredDraft?.hasOmittedPhotos ? RESTORED_WITHOUT_PHOTOS_NOTICE : null,
  );

  useEffect(() => {
    // 복원한 입력은 한 번만 쓰고 지웁니다. 다시 만료되면 그때의 입력을 새로 보관합니다.
    if (restoredDraft) clearRegisterDraft();
  }, [restoredDraft]);

  return { restoredDraft, draftNotice, dismissDraftNotice: () => setDraftNotice(null) };
}
