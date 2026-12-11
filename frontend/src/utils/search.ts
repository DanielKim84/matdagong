/** 검색어를 띄어쓰기로 나눈 단어들입니다(소문자, 중복 없음). 검색어가 비면 빈 목록입니다. */
export function searchWords(query: string): string[] {
  return [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
}

/**
 * 띄어 쓴 검색어를 단어마다 나눠, 모든 단어가 주어진 글 중 어딘가에 들어 있는지 봅니다(대소문자 무시, "서울 맛객").
 * 서버 장소 검색(LikePatterns.containsEachWord)과 같은 규칙입니다. 검색어가 비면 true입니다.
 */
export function matchesAllWords(texts: (string | null | undefined)[], query: string): boolean {
  const haystack = texts.filter(Boolean).join(" ").toLowerCase();
  return searchWords(query).every((word) => haystack.includes(word));
}
