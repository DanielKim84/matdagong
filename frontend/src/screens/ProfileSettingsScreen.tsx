import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAppData } from "../app/AppData";
import { back } from "../app/navigation";
import { TopBar } from "../components/ui";
import type { MyProfile } from "../models/community";
import CoverEditView from "./profile-edit/CoverEditView";
import PublicProfileTab from "./profile-edit/PublicProfileTab";
import AvoidTagsTab from "./profile-edit/AvoidTagsTab";
import TasteTagsTab from "./profile-edit/TasteTagsTab";
import { useProfileForm, type ProfileView } from "./profile-edit/useProfileForm";
import TasteTagRequestScreen, { type TagRequestKind } from "./TasteTagRequestScreen";

const TITLES: Record<ProfileView, string> = {
  profile: "공개 프로필 편집",
  cover: "배경 사진 편집",
  taste: "취향 태그",
  avoid: "피하고 싶은 조건",
};

/**
 * 프로필 편집(보드 15)입니다. 공개 프로필(15-01)에서 배경 사진(15-02) · 취향 태그(15-03) · 피하고 싶은 조건(15-04)으로
 * 들어가며, 네 화면이 한 폼을 함께 써서 어디서 저장해도 전부 저장합니다. 하위 화면은 저장하면 공개 프로필 화면으로 돌아갑니다.
 */
export default function ProfileSettingsScreen({ profile, view }: { profile: MyProfile; view: ProfileView }) {
  const { accessToken, tasteTags, actions } = useAppData();
  const form = useProfileForm({
    accessToken,
    profile,
    options: tasteTags,
    onSave: actions.saveProfile,
    onError: (message, title = "프로필을 저장하지 못했어요") => actions.notify({ kind: "error", title, message }),
    onRestored: () =>
      actions.notify({
        kind: "info",
        title: "적던 내용을 되살렸어요",
        message: "로그인하기 전에 적은 내용이에요. 확인하고 저장해 주세요.",
      }),
  });
  // 열린 제안 화면의 종류(취향 태그 · 매장 이용 조건). 닫혀 있으면 null입니다.
  const [requestKind, setRequestKind] = useState<TagRequestKind | null>(null);
  const isSub = view !== "profile";

  // 하위 화면에서 저장하지 않고 나가면(위 뒤로 버튼·휴대폰 뒤로가기·배경 사진 취소) 그 화면에서 바꾼 것만 되돌립니다.
  // 저장하고 나갈 때는 되돌리지 않도록 표시해 둡니다.
  const previousView = useRef(view);
  const isLeavingSaved = useRef(false);
  useEffect(() => {
    const left = previousView.current;
    previousView.current = view;
    if (left === view || left === "profile") return;
    if (isLeavingSaved.current) isLeavingSaved.current = false;
    else form.discardView(left);
  }, [view]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    if ((await form.submit(event)) && isSub) {
      isLeavingSaved.current = true;
      back("profile-edit");
    }
  }
  /** 배경 사진 취소: 공개 프로필 화면으로 돌아갑니다(나가면서 이번에 고른 사진·삭제를 되돌림). */
  function cancelCover() {
    back("profile-edit");
  }

  return (
    <>
      <main className="r-screen r-me-edit profile-settings">
        <TopBar title={TITLES[view]} fallback={isSub ? "profile-edit" : "my"} />
        <form onSubmit={(event) => void submit(event)}>
          {view === "profile" && <PublicProfileTab form={form} />}
          {view === "cover" && <CoverEditView form={form} />}
          {view === "taste" && <TasteTagsTab form={form} onRequestTag={setRequestKind} />}
          {view === "avoid" && <AvoidTagsTab form={form} onRequestTag={setRequestKind} />}
          <footer className={`settings-save-bar r-me-edit__save ${view === "cover" ? "has-cancel" : ""}`}>
            {view === "cover" && (
              <button className="r-button r-button--secondary" type="button" onClick={cancelCover}>
                취소
              </button>
            )}
            <button className="r-button r-button--primary r-button--block" type="submit" disabled={form.isSaving}>
              {form.isSaving ? "저장하는 중…" : "저장"}
            </button>
          </footer>
        </form>
      </main>
      {requestKind && (
        <TasteTagRequestScreen
          kind={requestKind}
          onClose={() => setRequestKind(null)}
          onRequest={actions.requestTag}
          onLoad={actions.loadTagRequests}
        />
      )}
    </>
  );
}
