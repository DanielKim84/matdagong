import { useEffect, useState } from "react";
import { RETRY_LATER_MESSAGE } from "../../app/AppData";
import { NICKNAME_TAKEN_MESSAGE } from "../../components/NicknameCheckNote";
import { registerMembership } from "../../services/auth";
import { ApiError } from "../../services/http";
import { ensureMyProfile, importSocialAvatar, updateMyProfile, uploadProfileImage } from "../../services/profile";
import { useAvatarDraft } from "../../hooks/useAvatarDraft";
import { useHistoryStep } from "../../hooks/useHistoryStep";
import { getTasteTags } from "../../services/community";
import { MAX_NICKNAME_LENGTH, type FoodFocus, type TasteTag } from "../../models/community";
import { filterTagsForFocus } from "../../models/tasteTags";
import { errorMessage } from "../../utils/errorMessage";
import type { LoadState } from "./loadRecommendations";
import SignupMatchStep from "./SignupMatchStep";
import SignupNameStep from "./SignupNameStep";
import SignupPhotoField from "./SignupPhotoField";
import SignupTasteStep from "./SignupTasteStep";

/** 가입 단계 순서입니다. 단계마다 이동 기록을 쌓아 휴대폰·브라우저 뒤로가기도 앞 단계로 돌아갑니다(useHistoryStep). */
const STEPS = ["name", "taste", "match"] as const;

/**
 * 닉네임 칸에 미리 채울 이름입니다. 네이버는 별명을 정하지 않은 계정에 "hosu****"처럼 가린 아이디를 주므로,
 * 가린 글자(*)가 있으면 그대로 쓰지 않고 빈칸에서 시작합니다(카카오 별명은 그대로).
 */
function suggestedNickname(name: string): string {
  return name.includes("*") ? "" : name.trim().slice(0, MAX_NICKNAME_LENGTH);
}

/** 가입 마지막 프로필 저장에서 닉네임이 겹친 경우입니다(회원 가입 등 다른 요청의 409와 구분). */
class NicknameTakenError extends Error {}

/** 소셜 로그인 뒤 처음 온 사용자가 닉네임 → 취향 → 입맛 맞는 맛객 순서로 가입을 마칩니다. */
export default function SignupScreen({
  accessToken,
  displayName: initialName,
  email: initialEmail,
  profileImageUrl,
  onBack,
  onComplete,
}: {
  accessToken: string;
  displayName: string;
  email: string;
  /** 로그인한 카카오·네이버 계정의 프로필 사진 주소. 사진 제공에 동의하지 않았으면 null입니다. */
  profileImageUrl: string | null;
  /** 1단계의 뒤로 버튼(보드 04-02): 서비스 소개로 돌아갑니다(app/startupView가 브라우저 뒤로가기와 같은 길로 맞춤). */
  onBack: () => void;
  /** 가입을 마치면 정한 닉네임과 함께 부릅니다(앱이 그 이름으로 시작). */
  onComplete: (displayName: string) => void;
}) {
  const [displayName, setDisplayName] = useState(() => suggestedNickname(initialName));
  // 프로필 사진은 소셜 사진으로 시작하고, 1단계에서 다른 사진을 고르거나(avatarDraft) 기본 캐릭터로 되돌릴 수 있습니다.
  const [usesSocialPhoto, setUsesSocialPhoto] = useState(!!profileImageUrl);
  const [error, setError] = useState("");
  // 뒤로 가면 뒤 단계의 오류 문구는 지웁니다.
  const { step: stepIndex, move, finish } = useHistoryStep("signup", STEPS.length - 1, () => setError(""));
  const step = STEPS[stepIndex];
  const avatarDraft = useAvatarDraft(setError);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tasteTags, setTasteTags] = useState<TasteTag[]>([]);
  const [tagsState, setTagsState] = useState<LoadState>("loading");
  // 찾는 분야는 처음에 모든 분야로 두고, 고르면 그 분야의 태그 분류만 보여 줍니다. 분야를 바꿔도 고른 태그는 지우지 않고
  // 저장할 때 그 분야 것만 보냅니다(프로필 편집의 취향 태그와 같은 규칙). 나중에 프로필 편집의 취향 태그에서 바꿀 수 있습니다.
  const [tasteFocus, setTasteFocus] = useState<FoodFocus>("BOTH");
  const [pickedTags, setPickedTags] = useState<string[]>([]);
  const [isMembershipComplete, setIsMembershipComplete] = useState(false);

  useEffect(() => {
    let active = true;
    getTasteTags(accessToken)
      .then((tags) => {
        if (!active) return;
        setTasteTags(tags);
        setTagsState("ready");
      })
      .catch(() => {
        if (!active) return;
        setTasteTags([]);
        setTagsState("error");
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  /** 회원 가입 → 맛객 프로필 만들기 → 취향 저장 → 프로필 사진(고른 파일 올리기 또는 소셜 사진 가져오기) 순서입니다. 실패하면 같은 단계에서 다시 시도하고, 끝난 회원 가입은 건너뜁니다. */
  async function finishSignup(tags: string[]): Promise<boolean> {
    setIsSubmitting(true);
    setError("");
    try {
      if (!isMembershipComplete) {
        // 연락용 이메일은 로그인한 소셜 계정의 것을 그대로 씁니다(가입 화면에서 따로 받지 않음, 보드 04-02).
        await registerMembership(accessToken, { displayName, email: initialEmail.trim() || null });
        setIsMembershipComplete(true);
      }
      // 취향은 선택 사항입니다. 고르지 않아도 같은 가입 절차로 진행합니다.
      // 1단계에서 확인한 뒤 다른 맛객이 같은 닉네임을 먼저 쓰면, 프로필은 서버가 접미사를 붙여 만들고 아래 수정이 409로
      // 알립니다. 그때는 1단계로 돌아가 다시 고르게 합니다(다시 시도하면 만든 프로필에 고른 이름을 저장).
      const profile = await ensureMyProfile(accessToken, displayName.trim());
      await updateMyProfile(accessToken, {
        nickname: displayName.trim(),
        intro: profile.intro ?? "",
        // 고른 취향 태그가 맛객 프로필에 보이는 태그이자 맛객 취향 %에 쓰는 태그입니다(하나로 합침).
        profileTags: filterTagsForFocus(tags, tasteFocus, tasteTags),
        tasterFocus: tasteFocus,
        activityScope: profile.activityScope,
        activityRegions: profile.activityRegions,
        excludedTags: profile.excludedTags,
      }).catch((cause: unknown) => {
        throw cause instanceof ApiError && cause.status === 409 ? new NicknameTakenError() : cause;
      });
      // 사진은 덤이라 가져오지 못해도 가입은 마칩니다(나중에 프로필 편집에서 올릴 수 있음).
      if (avatarDraft.file) {
        await uploadProfileImage(accessToken, avatarDraft.file).catch(() => undefined);
      } else if (profileImageUrl && usesSocialPhoto) {
        await importSocialAvatar(accessToken, profileImageUrl).catch(() => undefined);
      }
      return true;
    } catch (cause) {
      if (cause instanceof NicknameTakenError) {
        move(-1, () => setError(`${NICKNAME_TAKEN_MESSAGE} 다른 이름을 정해 주세요.`));
        return false;
      }
      setError(errorMessage(cause, RETRY_LATER_MESSAGE));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }

  function submitName(name: string) {
    setDisplayName(name);
    if (!name.trim()) {
      setError("닉네임을 입력해 주세요.");
      return;
    }
    setError("");
    move(1);
  }

  async function submitTaste(tags: string[]) {
    if (!(await finishSignup(tags))) return;
    // 취향을 고르지 않았어도 3단계로 가서 많이 찾는 맛객을 추천합니다(loadRecommendations).
    move(1);
  }

  if (step === "name") {
    return (
      <SignupNameStep
        accessToken={accessToken}
        initialName={displayName}
        photo={
          <SignupPhotoField
            src={avatarDraft.preview ?? (usesSocialPhoto ? profileImageUrl : null)}
            isSocialPhoto={!avatarDraft.file && usesSocialPhoto}
            hasSocialPhoto={!!profileImageUrl}
            name={displayName}
            onChoose={(file) => {
              setError("");
              avatarDraft.choose(file);
            }}
            onRemove={() => {
              avatarDraft.reset();
              setUsesSocialPhoto(false);
            }}
            onUseSocialPhoto={() => {
              avatarDraft.reset();
              setUsesSocialPhoto(true);
            }}
          />
        }
        error={error}
        onBack={onBack}
        onSubmit={submitName}
      />
    );
  }

  if (step === "taste") {
    return (
      <SignupTasteStep
        tasteTags={tasteTags}
        tagsState={tagsState}
        focus={tasteFocus}
        onFocusChange={setTasteFocus}
        value={pickedTags}
        onChange={setPickedTags}
        error={error}
        isSubmitting={isSubmitting}
        onBack={() => move(-1)}
        onSubmit={(tags) => void submitTaste(tags)}
      />
    );
  }

  return (
    <SignupMatchStep
      accessToken={accessToken}
      tasteTags={tasteTags}
      onBack={() => move(-1)}
      onComplete={() => finish(() => onComplete(displayName.trim()))}
    />
  );
}
