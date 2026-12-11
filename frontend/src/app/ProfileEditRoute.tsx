import { EmptyState } from "../components/ui";
import ProfileSettingsScreen from "../screens/ProfileSettingsScreen";
import type { ProfileView } from "../screens/profile-edit/useProfileForm";
import { RETRY_LATER_MESSAGE, useAppData } from "./AppData";

const VIEWS: ProfileView[] = ["profile", "cover", "taste", "avoid"];

/**
 * 프로필 편집(#profile-edit, #profile-edit/cover|taste|avoid, 보드 15)입니다. 내 프로필을 받기 전에는 불러오는 중으로,
 * 처음 불러오기가 실패하면 오류와 "다시 불러오기"로 보여줍니다(communityStatus).
 * 화면(App)은 같은 screen 안에서 주소만 바뀌면 이 부품을 그대로 두므로, 공개 프로필과 하위 화면을 오가도 같은 폼을 씁니다(하위 화면에서 저장하지 않고 나오면 그 화면 것만 되돌림).
 */
export default function ProfileEditRoute({ routeId }: { routeId: string }) {
  const { myProfile, communityStatus, actions } = useAppData();
  if (!myProfile) {
    return communityStatus === "failed" ? (
      <EmptyState
        tone="error"
        title="프로필을 불러오지 못했어요"
        message={RETRY_LATER_MESSAGE}
        action={{ label: "다시 불러오기", onClick: () => void actions.refreshCommunity().catch(() => undefined) }}
      />
    ) : (
      <EmptyState tone="loading" title="프로필을 불러오고 있어요…" />
    );
  }
  const view = VIEWS.find((item) => item === routeId) ?? "profile";
  return <ProfileSettingsScreen profile={myProfile} view={view} />;
}
