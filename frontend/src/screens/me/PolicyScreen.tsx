import { go } from "../../app/navigation";
import PolicyBody, { type PolicyKey } from "../../components/PolicyBody";
import { Segmented, TopBar } from "../../components/ui";

const POLICY_TABS: { value: PolicyKey; label: string }[] = [
  { value: "terms", label: "이용약관" },
  { value: "privacy", label: "개인정보 처리방침" },
];

/**
 * 이용약관·개인정보 처리방침(#policy/terms, #policy/privacy, 보드 17-03): 위 탭으로 두 문서를 오가고, 본문(초안 안내 · 개정일 ·
 * 제목 · 조항)은 가입 화면과 같이 쓰는 components/PolicyBody가 카드 없이 이어 그립니다.
 */
export default function PolicyScreen({ routeId }: { routeId: string }) {
  const key: PolicyKey = routeId === "privacy" ? "privacy" : "terms";
  return (
    <main className="r-screen r-me-policy">
      <TopBar title="이용약관 · 개인정보" fallback="settings" />
      <div className="r-me-body">
        <Segmented<PolicyKey>
          label="볼 문서 고르기"
          value={key}
          // 탭을 바꿔도 뒤로 가기는 설정으로 바로 돌아가도록 주소만 바꿉니다.
          onChange={(next) => go("policy", next, true)}
          options={POLICY_TABS}
        />
        <PolicyBody type={key} />
      </div>
    </main>
  );
}
