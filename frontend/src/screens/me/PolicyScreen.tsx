import { useEffect, useState } from "react";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import { EmptyState, Segmented, TopBar } from "../../components/ui";
import { getPolicy, type PolicyDocument } from "../../services/publicInfo";
import { errorMessage } from "../../utils/errorMessage";

type PolicyKey = "terms" | "privacy";

const POLICY_TABS: { value: PolicyKey; label: string }[] = [
  { value: "terms", label: "이용약관" },
  { value: "privacy", label: "개인정보 처리방침" },
];

/** 조항 하나입니다. 문자열은 문단, 문자열 배열은 번호 목록입니다. */
type PolicySection = { title: string; blocks: (string | string[])[] };

/**
 * 서버가 준 본문을 조항으로 나눕니다. 줄의 뜻은 서버 PolicyDocuments와 같습니다: "## "는 조항 제목, "- "는 목록(이어진 줄끼리 한 목록),
 * 나머지는 문단입니다. 첫 제목 앞의 글은 제목 없는 조항으로 둡니다.
 */
function sectionsOf(body: string): PolicySection[] {
  const sections: PolicySection[] = [];
  let current: PolicySection = { title: "", blocks: [] };
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) {
      if (current.title || current.blocks.length) sections.push(current);
      current = { title: line.slice(3).trim(), blocks: [] };
    } else if (line.startsWith("- ")) {
      const last = current.blocks.at(-1);
      if (Array.isArray(last)) last.push(line.slice(2).trim());
      else current.blocks.push([line.slice(2).trim()]);
    } else {
      current.blocks.push(line);
    }
  }
  if (current.title || current.blocks.length) sections.push(current);
  return sections;
}

/**
 * 이용약관·개인정보 처리방침(#policy/terms, #policy/privacy, 보드 17-03): 위 탭으로 두 문서를 오가고, 회색 초안 안내 · 개정일 ·
 * "맛다공 이용약관 (초안)" 제목 · 번호 붙은 조항을 카드 없이 이어 둡니다. 본문은 관리자 "운영 설정"에서 고치는 서버 문서이고(가장 높은 판),
 * 숫자·운영자 정보는 서버가 운영 설정 값으로 채워 줍니다. 초안 안내·"(초안)"은 문서가 초안일 때만 보입니다.
 */
export default function PolicyScreen({ routeId }: { routeId: string }) {
  const key: PolicyKey = routeId === "privacy" ? "privacy" : "terms";
  const [loaded, setLoaded] = useState<{ key: PolicyKey; document: PolicyDocument } | null>(null);
  const [failed, setFailed] = useState<{ key: PolicyKey; message: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(null);
    getPolicy(key)
      .then((document) => {
        if (active) setLoaded({ key, document });
      })
      .catch((cause: unknown) => {
        if (active) setFailed({ key, message: errorMessage(cause, "문서를 불러오지 못했어요.") });
      });
    return () => {
      active = false;
    };
  }, [key, retry]);

  const document = loaded?.key === key ? loaded.document : null;
  const error = failed?.key === key ? failed.message : "";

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
        {error ? (
          <EmptyState
            tone="error"
            title="문서를 불러오지 못했어요"
            message={error}
            action={{ label: "다시 불러오기", onClick: () => setRetry((count) => count + 1) }}
          />
        ) : !document ? (
          <EmptyState tone="loading" title="문서를 불러오고 있어요…" />
        ) : (
          <>
            {document.draft && (
              <p className="r-info-note">
                <Icon name="info" />
                현재 정책 본문은 법률 검토 전 초안입니다.
              </p>
            )}
            <p className="r-me-policy__date">
              개정일: {document.effectiveLabel}
              {document.draft ? " (초안)" : ""}
            </p>

            <article className="r-me-policy__doc" aria-labelledby="r-me-policy-title">
              <h1 id="r-me-policy-title">
                맛다공 {document.title}
                {document.draft ? " (초안)" : ""}
              </h1>
              <p className="r-me-policy__summary">{document.summary}</p>
              {sectionsOf(document.body).map((section, sectionIndex) => (
                <section key={`${sectionIndex}-${section.title}`}>
                  {section.title && <h2>{section.title}</h2>}
                  {section.blocks.map((block, index) =>
                    typeof block === "string" ? (
                      <p key={index}>{block}</p>
                    ) : (
                      <ol key={index}>
                        {block.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ol>
                    ),
                  )}
                </section>
              ))}
            </article>
          </>
        )}
      </div>
    </main>
  );
}
