import { useState, type FormEvent, type ReactNode } from "react";
import Icon from "../../components/Icon";
import NicknameCheckNote from "../../components/NicknameCheckNote";
import PolicyBody, { type PolicyKey } from "../../components/PolicyBody";
import Sheet from "../../components/Sheet";
import StepProgress from "../../components/StepProgress";
import { useFitZoom } from "../../hooks/useFitZoom";
import { useNicknameCheck } from "../../hooks/useNicknameCheck";
import { MAX_NICKNAME_LENGTH } from "../../models/community";

/**
 * 가입할 때 꼭 받아야 하는 동의 세 줄입니다(2026-12-29 사용자 결정). 셋을 모두 체크해야 다음으로 넘어가고, 서버(dagong-auth
 * MembershipModels.JoinRequest.agreed)도 동의 없이는 가입시키지 않습니다. policy가 있는 줄은 "보기"로 그 문서를 시트로 엽니다.
 */
const CONSENTS: { key: string; label: string; policy?: PolicyKey; policyTitle?: string }[] = [
  { key: "age", label: "만 14세 이상이에요" },
  { key: "terms", label: "이용약관에 동의해요", policy: "terms", policyTitle: "이용약관" },
  { key: "privacy", label: "개인정보 처리방침에 동의해요", policy: "privacy", policyTitle: "개인정보 처리방침" },
];

/**
 * 가입 1단계 · 이름과 사진(보드 04-02): 단계 표시 → "프로필을 만들어주세요." → 가운데 큰 프로필 사진(photo, SignupPhotoField)
 * → 닉네임 → 필수 동의 세 줄(보드 04-02에는 없음, board-gaps) → 다음. 사진 상태는 다음 단계에서도 남도록 SignupScreen이 들고 있습니다. 연락용 이메일은 로그인한 계정의 것을 그대로 씁니다.
 * 입력하는 동안 다른 맛객이 쓰는 닉네임인지 확인하고, 겹치거나 확인 중이거나 동의가 하나라도 빠지면 다음으로 넘어가지 않습니다.
 */
export default function SignupNameStep({
  accessToken,
  initialName,
  photo,
  error,
  onBack,
  onSubmit,
}: {
  accessToken: string;
  initialName: string;
  photo: ReactNode;
  error: string;
  onBack: () => void;
  onSubmit: (displayName: string) => void;
}) {
  const fitZoom = useFitZoom();
  const [displayName, setDisplayName] = useState(initialName);
  const nicknameCheck = useNicknameCheck(accessToken, displayName);
  // 체크한 동의 줄. 2·3단계에서 돌아와도 남도록 화면을 다시 그리지 않는 SignupScreen이 아니라 여기 두되, 1단계를 통과해야만
  // 가입 요청이 나가므로 SignupScreen은 동의했다고 보고 보냅니다.
  const [agreed, setAgreed] = useState<string[]>([]);
  const [openPolicy, setOpenPolicy] = useState<(typeof CONSENTS)[number] | null>(null);
  const hasAgreedAll = CONSENTS.every((consent) => agreed.includes(consent.key));
  const canSubmit = !!displayName.trim() && nicknameCheck !== "taken" && nicknameCheck !== "checking" && hasAgreedAll;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit) onSubmit(displayName);
  }

  return (
    <main className="r-screen r-onboarding r-onboarding-signup r-signup-step" style={fitZoom}>
      <form className="r-onboarding-signup__form" onSubmit={submit} noValidate>
        <StepProgress
          step={1}
          total={3}
          label="가입 진행"
          onBack={onBack}
          backLabel="서비스 소개로"
          className="r-onboarding-progress"
        />
        <div className="r-onboarding-signup__content">
          <header className="r-onboarding-heading">
            <h1 className="r-display">프로필을 만들어주세요.</h1>
            <p className="r-muted">맛다공에서 사용할 사진과 닉네임이에요.</p>
          </header>
          {photo}
          <div className="r-onboarding-field">
            <label htmlFor="signup-display-name">닉네임</label>
            <span className="r-onboarding-field__input">
              <input
                id="signup-display-name"
                required
                maxLength={MAX_NICKNAME_LENGTH}
                autoComplete="nickname"
                value={displayName}
                aria-invalid={!!error || nicknameCheck === "taken"}
                aria-describedby="signup-display-name-check"
                onChange={(event) => setDisplayName(event.target.value.slice(0, MAX_NICKNAME_LENGTH))}
              />
              <small aria-label={`${displayName.length}자, 최대 ${MAX_NICKNAME_LENGTH}자`}>
                {displayName.length}/{MAX_NICKNAME_LENGTH}
              </small>
            </span>
            <NicknameCheckNote id="signup-display-name-check" check={nicknameCheck} />
          </div>
          <ul className="r-signup-consents" aria-label="필수 동의">
            {CONSENTS.map((consent) => (
              <li key={consent.key}>
                <label>
                  <input
                    type="checkbox"
                    checked={agreed.includes(consent.key)}
                    onChange={(event) =>
                      setAgreed((current) =>
                        event.target.checked ? [...current, consent.key] : current.filter((key) => key !== consent.key),
                      )
                    }
                  />
                  <span className="r-signup-consents__box" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                  <span className="r-signup-consents__text">(필수) {consent.label}</span>
                </label>
                {consent.policy && (
                  <button type="button" className="r-text-button" onClick={() => setOpenPolicy(consent)}>
                    보기
                  </button>
                )}
              </li>
            ))}
          </ul>
          {error && (
            <p className="r-error-text" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="r-onboarding-footer">
          <button type="submit" className="r-button r-button--primary r-button--block" disabled={!canSubmit}>
            다음
          </button>
        </div>
      </form>
      {openPolicy?.policy && (
        <Sheet title={openPolicy.policyTitle ?? ""} onClose={() => setOpenPolicy(null)}>
          <div className="r-signup-policy">
            <PolicyBody type={openPolicy.policy} />
          </div>
        </Sheet>
      )}
    </main>
  );
}
