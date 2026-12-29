import { useEffect, useState } from "react";
import { getPolicy, type PolicyDocument } from "../services/publicInfo";
import { errorMessage } from "../utils/errorMessage";
import Icon from "./Icon";
import { EmptyState } from "./ui";

export type PolicyKey = "terms" | "privacy";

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
 * 이용약관·개인정보 처리방침 본문입니다(회색 초안 안내 · 개정일 · "맛다공 이용약관 (초안)" 제목 · 번호 붙은 조항). 설정의 약관 화면
 * (screens/me/PolicyScreen)과 가입 1단계 동의 줄의 "보기" 시트(screens/onboarding/SignupNameStep)가 같이 씁니다. 본문은 관리자
 * "운영 설정"에서 고치는 서버 문서이고(가장 높은 판), 숫자·운영자 정보는 서버가 운영 설정 값으로 채워 줍니다. 초안 안내·"(초안)"은
 * 문서가 초안일 때만 보입니다. 로그인 없이도 받는 공개 문서라 가입 전에도 열립니다.
 */
export default function PolicyBody({ type }: { type: PolicyKey }) {
  const [loaded, setLoaded] = useState<{ key: PolicyKey; document: PolicyDocument } | null>(null);
  const [failed, setFailed] = useState<{ key: PolicyKey; message: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(null);
    getPolicy(type)
      .then((document) => {
        if (active) setLoaded({ key: type, document });
      })
      .catch((cause: unknown) => {
        if (active) setFailed({ key: type, message: errorMessage(cause, "문서를 불러오지 못했어요.") });
      });
    return () => {
      active = false;
    };
  }, [type, retry]);

  const document = loaded?.key === type ? loaded.document : null;
  const error = failed?.key === type ? failed.message : "";

  if (error) {
    return (
      <EmptyState
        tone="error"
        title="문서를 불러오지 못했어요"
        message={error}
        action={{ label: "다시 불러오기", onClick: () => setRetry((count) => count + 1) }}
      />
    );
  }
  if (!document) return <EmptyState tone="loading" title="문서를 불러오고 있어요…" />;
  return (
    <>
      {document.draft && (
        <p className="r-info-note">
          <Icon name="info" />
          현재 정책 본문은 법률 검토 전 초안이에요.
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
  );
}
