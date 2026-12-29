import { useEffect, useState, type FormEvent } from "react";
import { RETRY_LATER_MESSAGE } from "../../app/AppData";
import { NICKNAME_TAKEN_MESSAGE } from "../../components/NicknameCheckNote";
import { useAvatarDraft } from "../../hooks/useAvatarDraft";
import { useNicknameCheck } from "../../hooks/useNicknameCheck";
import { useRegionCatalog } from "../../hooks/useRegionCatalog";
import { isSessionExpiredError } from "../../services/http";
import { ProfilePartlySavedError } from "../../services/profile";
import { saveProfileEditDraft, takeProfileEditDraft } from "../../services/profileEditDraft";
import {
  MAX_ACTIVITY_REGIONS,
  MAX_NICKNAME_LENGTH,
  type ActivityScope,
  type MyProfile,
  type ProfileChanges,
  type TasteTag,
} from "../../models/community";
import { isAvoidableVisitTag } from "../../models/tasteTags";
import { PROFILE_RULES } from "../../models/appRules";
import { errorMessage } from "../../utils/errorMessage";
import { useCoverDraft } from "./useCoverDraft";

/**
 * 프로필 편집의 네 화면(보드 15): 공개 프로필(15-01) · 배경 사진(15-02) · 취향 태그(15-03) · 피하고 싶은 조건(15-04).
 * 주소 #profile-edit/<view>로 오가며, 한 폼(useProfileForm)을 함께 써서 어느 화면에서 저장해도 전부 한 번에 저장합니다.
 * 하위 화면에서 저장하지 않고 나가면 그 화면에서 바꾼 것만 저장된 값으로 되돌립니다(discardView). 공개 프로필 화면에서 고친 것을
 * 저장하지 않고 나가려 하면 먼저 묻습니다(hasUnsavedChanges).
 */
export const PROFILE_VIEWS = ["profile", "cover", "taste", "avoid"] as const;
export type ProfileView = (typeof PROFILE_VIEWS)[number];

/** 소개 최대 글자 수입니다(서버 검증과 같은 값, shared/app-rules.json). */
export const MAX_INTRO_LENGTH = PROFILE_RULES.introMax;

/** 프로필 편집 화면의 입력 상태와 저장 동작입니다. 네 화면(ProfileView)이 한 폼을 함께 저장합니다. */
export function useProfileForm({
  accessToken,
  profile,
  options,
  onSave,
  onError,
  onRestored,
}: {
  accessToken: string;
  profile: MyProfile;
  options: TasteTag[];
  onSave: (changes: ProfileChanges) => Promise<void>;
  /** 실패 안내. title을 주지 않으면 부른 화면의 기본 제목("프로필을 저장하지 못했어요")을 씁니다. */
  onError: (message: string, title?: string) => void;
  /** 로그인 만료로 보관해 둔 입력을 되살렸을 때 알립니다. */
  onRestored: () => void;
}) {
  const { regions, hasCatalogError, retry: retryRegions } = useRegionCatalog();
  const avatar = useAvatarDraft(onError);
  const cover = useCoverDraft(profile, onError);
  // 매장 이용(VISIT)을 뺀 분류는 취향 태그로 고릅니다. 피하고 싶은 조건은 매장 이용 태그 중 피하는 이유가 될 수 있는 것만
  // (태그 사전의 visitRole AVOID·BOTH, 예: 주차 어려움·반려동물 동반) 보여 주고, 주차 편리·친절 경험처럼 찾아가는 이유는 뺍니다.
  // 새 매장 이용 태그도 사전에 역할을 함께 넣으므로 화면이 이름을 보고 나누지 않습니다(서버도 같은 기준으로 다시 확인).
  const positiveOptions = options.filter((tag) => tag.tagGroup !== "VISIT");
  const avoidOptions = options.filter(isAvoidableVisitTag);
  // 로그인 만료로 보관해 둔 입력이 있으면 한 번 되살립니다(services/profileEditDraft). 없으면 저장된 프로필 값입니다.
  const [restored] = useState(() => takeProfileEditDraft(profile.accountId));
  const [nickname, setNickname] = useState(restored?.nickname ?? profile.nickname);
  const [intro, setIntro] = useState(restored?.intro ?? profile.intro ?? "");
  // 지금 내 닉네임은 묻지 않습니다. 겹치면 입력칸 아래에 알리고 저장을 막습니다(저장 요청도 서버에서 다시 확인).
  const nicknameCheck = useNicknameCheck(accessToken, nickname, profile.nickname);
  // 취향 태그(맛객 프로필에 보이고 맛객 취향 %에도 씀)
  const [profileTags, setProfileTags] = useState(restored?.profileTags ?? profile.profileTags);
  const [excludedTags, setExcludedTags] = useState(restored?.excludedTags ?? profile.excludedTags);
  const [activityScope, setActivityScope] = useState<ActivityScope>(restored?.activityScope ?? profile.activityScope);
  // 활동 지역(최대 MAX_ACTIVITY_REGIONS곳)은 법정동 공식 이름을 이은 한 줄씩입니다. 더하기는 RegionAddSheet가 합니다.
  const [activityRegions, setActivityRegions] = useState<string[]>(
    restored?.activityRegions ?? profile.activityRegions,
  );
  useEffect(() => {
    if (restored) onRestored();
    // 처음 그릴 때 한 번만 알립니다.
  }, []);
  const [isSaving, setIsSaving] = useState(false);
  // 사전에 있는 취향 태그만 보여 주고 저장합니다(사전에서 빠진 이름은 버림, 피하고 싶은 조건과 같은 규칙).
  const visibleTags = profileTags.filter((tag) => positiveOptions.some((option) => option.name === tag));
  // 저장된 프로필과 달라진 것이 있는지(저장하지 않고 나갈 때 묻는 데 씀, ProfileSettingsScreen). 저장할 때와 같은 모양(앞뒤 공백 뺌,
  // 여행 위주면 지역 없음)으로 견주고, 태그는 사전을 못 받았을 때도 달라졌다고 하지 않도록 고른 값 그대로 견줍니다.
  const isSameList = (left: string[], right: string[]) => left.join("\n") === right.join("\n");
  const hasUnsavedChanges =
    nickname.trim() !== profile.nickname ||
    intro.trim() !== (profile.intro ?? "").trim() ||
    activityScope !== profile.activityScope ||
    !isSameList(activityScope === "TRAVEL" ? [] : activityRegions, profile.activityRegions) ||
    !isSameList(profileTags, profile.profileTags) ||
    !isSameList(excludedTags, profile.excludedTags) ||
    !!avatar.file ||
    avatar.isRemoved ||
    cover.files.length > 0 ||
    cover.removedPhotoIds.length > 0;

  function changeNickname(value: string) {
    setNickname(value.slice(0, MAX_NICKNAME_LENGTH));
  }

  function changeIntro(value: string) {
    setIntro(value.slice(0, MAX_INTRO_LENGTH));
  }

  /**
   * 활동 범위만 바꾸고 고른 지역은 지우지 않습니다. 여행 위주면 지역을 숨기고 저장할 때 비우며(서버도 TRAVEL이면 저장하지 않음),
   * 다시 지역 중심·둘 다로 돌아오면 고른 지역이 그대로 보입니다.
   */
  function changeActivityScope(scope: ActivityScope) {
    setActivityScope(scope);
  }

  /** 활동 지역 더하기: 같은 곳은 다시 넣지 않고 최대 MAX_ACTIVITY_REGIONS곳까지입니다. */
  function addActivityRegion(region: string) {
    setActivityRegions((current) =>
      current.includes(region) || current.length >= MAX_ACTIVITY_REGIONS ? current : [...current, region],
    );
  }
  function removeActivityRegion(region: string) {
    setActivityRegions((current) => current.filter((item) => item !== region));
  }

  /**
   * 하위 화면에서 저장하지 않고 나가면(뒤로 버튼·휴대폰 뒤로가기) 그 화면에서 바꾼 것을 마지막으로 저장된 값(profile)으로 되돌립니다.
   * 다시 들어왔을 때 저장하지 않은 고친 내용이 남아 있으면, 저장된 것처럼 보였다가 나중에 사라져 헷갈리기 때문입니다.
   */
  function discardView(view: ProfileView) {
    if (view === "cover") cover.reset();
    if (view === "taste") setProfileTags(profile.profileTags);
    if (view === "avoid") setExcludedTags(profile.excludedTags);
  }

  /** 네 화면 어디서 눌러도 폼 전체를 저장합니다. 저장했으면 true라, 하위 화면은 저장 뒤 공개 프로필 화면으로 돌아갑니다. */
  async function submit(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    if (!nickname.trim()) {
      onError("공개 프로필 화면에서 맛객 닉네임을 입력해 주세요.");
      return false;
    }
    if (nicknameCheck === "taken") {
      onError(`${NICKNAME_TAKEN_MESSAGE} 다른 이름을 정해 주세요.`);
      return false;
    }
    setIsSaving(true);
    try {
      await onSave({
        nickname: nickname.trim(),
        intro: intro.trim(),
        profileTags: visibleTags,
        activityScope,
        activityRegions: activityScope === "TRAVEL" ? [] : activityRegions,
        // 사전에서 빠졌거나 이제 고를 수 없는 조건은 저장하지 않습니다(다른 태그와 같은 규칙).
        excludedTags: excludedTags.filter((tag) => avoidOptions.some((option) => option.name === tag)),
        avatarFile: avatar.file,
        coverFiles: cover.files,
        removedCoverPhotoIds: cover.removedPhotoIds,
        shouldRemoveAvatar: avatar.isRemoved,
      });
      avatar.reset();
      cover.reset();
      return true;
    } catch (cause) {
      if (isSessionExpiredError(cause)) {
        // 다시 로그인하는 동안 적은 글 · 고른 값을 보관하고, 돌아오면 이 화면에서 되살립니다(사진은 보관하지 않음).
        saveProfileEditDraft(profile.accountId, {
          nickname,
          intro,
          profileTags,
          excludedTags,
          activityScope,
          activityRegions,
        });
        const hasNewPhoto = !!avatar.file || !!cover.files?.length;
        onError(
          `적은 내용은 로그인 뒤 이 화면에서 되살려요.${hasNewPhoto ? " 새로 고른 사진은 다시 골라 주세요." : ""}`,
          "로그인 시간이 지나 다시 로그인하고 있어요",
        );
        return false;
      }
      // 글·태그는 저장됐고 사진 단계만 실패했으면 그렇게 나눠 알립니다. 고른 사진은 그대로 두어 다시 저장할 수 있습니다
      // (화면의 프로필은 useCommunity.saveProfile이 서버 값으로 다시 맞춤).
      if (cause instanceof ProfilePartlySavedError) {
        onError(
          `${cause.message} 사진 말고 다른 내용은 저장했어요. 사진은 저장을 다시 눌러 주세요.`,
          "일부만 저장했어요",
        );
      } else {
        onError(errorMessage(cause, RETRY_LATER_MESSAGE));
      }
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  return {
    profile,
    regions,
    hasCatalogError,
    retryRegions,
    avatar,
    cover,
    positiveOptions,
    avoidOptions,
    nickname,
    changeNickname,
    nicknameCheck,
    intro,
    changeIntro,
    tasteTags: visibleTags,
    changeTasteTags: setProfileTags,
    excludedTags,
    changeExcludedTags: setExcludedTags,
    activityScope,
    changeActivityScope,
    activityRegions,
    addActivityRegion,
    removeActivityRegion,
    isSaving,
    hasUnsavedChanges,
    submit,
    discardView,
  };
}

export type ProfileForm = ReturnType<typeof useProfileForm>;
