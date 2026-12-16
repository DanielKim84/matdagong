/** 화면에 보이는 날짜·숫자·거리·분류 표시를 한곳에서 맞춥니다. 화면에서 toLocaleString을 직접 쓰지 않습니다. */

export const DAY_MS = 24 * 60 * 60 * 1000;

const NUMBER_FORMAT = new Intl.NumberFormat("ko-KR");

/** ISO-8601 문자열 등을 시각(ms)으로 바꿉니다. 값이 없거나 읽을 수 없으면 null입니다. */
export function parseTime(value?: string | number | Date | null): number | null {
  if (value === null || value === undefined || value === "") return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/** 기기 시간대로 그날 0시의 시각(ms)입니다. 오늘·이번 주처럼 날짜로 묶을 때 씁니다. */
export function startOfDay(now = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

/**
 * "3시간 전", "어제", "3일 전"처럼 기록 시각을 짧게 보여 주고, 일주일이 지나면 다른 날짜와 같은 "2026.10.26"입니다.
 * 값이 없거나 읽을 수 없으면 빈 문자열입니다.
 */
export function formatRelativeTime(value?: string | null): string {
  const time = parseTime(value);
  if (time === null) return "";
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "어제";
  if (days < 7) return `${days}일 전`;
  return formatDotDate(time);
}

/** 그 시각부터 지금까지 지난 달 수(30.4일을 한 달로 셈)입니다. 읽을 수 없으면 null입니다. */
export function monthsSince(value?: string | null): number | null {
  const time = parseTime(value);
  return time === null ? null : Math.max(0, Math.floor((Date.now() - time) / (DAY_MS * 30.4)));
}

/**
 * "오늘", "어제", "12일 전", "3개월 전", "1년 전"처럼 날짜가 얼마나 지났는지만 짧게 알립니다. 시각보다 "얼마나 오래된
 * 정보인가"가 중요한 곳(맛집 상세 대표 메뉴의 "N개월 전 기록")에 씁니다. 읽을 수 없으면 빈 문자열입니다.
 */
export function formatAge(value?: string | null): string {
  const time = parseTime(value);
  if (time === null) return "";
  const days = Math.round((startOfDay() - startOfDay(new Date(time))) / DAY_MS);
  if (days <= 0) return "오늘";
  if (days === 1) return "어제";
  const months = monthsSince(value) ?? 0;
  if (months < 1) return `${days}일 전`;
  if (months < 12) return `${months}개월 전`;
  return `${Math.floor(months / 12)}년 전`;
}

/** 일요일부터 요일 한 글자(기록 달력 머리줄 · 요일 붙은 날짜). */
export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** "11월 25일 (수)". 날짜로 묶는 띠(알림 · 최근 본 곳)와 기록 달력 "12월 2일 (수)의 기록"이 같이 씁니다. */
export function formatDayWithWeekday(value: string | number | Date): string {
  const time = parseTime(value);
  return time === null ? "" : `${formatMonthDay(time)} (${WEEKDAYS[new Date(time).getDay()]})`;
}

/** "10월 26일". 요일이 붙는 묶음 머리(formatDayWithWeekday)에만 씁니다. 날짜 하나를 알릴 때는 formatDotDate입니다. */
function formatMonthDay(value?: string | number | Date | null): string {
  const time = parseTime(value);
  return time === null ? "" : new Date(time).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
}

/**
 * "2025.03.31"처럼 점으로 나눈 날짜(기기 시간대)입니다. 앱에서 날짜 하나를 알릴 때는 모두 이 형식입니다(목록 카드 · 구독 다음 연장 ·
 * 구독 관리 시트 · 알림 · 맛객 프로필, 2026-12-04). 읽을 수 없는 값은 빈 문자열입니다.
 */
export function formatDotDate(value?: string | number | Date | null): string {
  const time = parseTime(value);
  if (time === null) return "";
  const date = new Date(time);
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
}

/** "12,345". 숫자가 아니면 "0"입니다. */
export function formatNumber(value?: number | null): string {
  return NUMBER_FORMAT.format(value != null && Number.isFinite(value) ? value : 0);
}

/** "12,000원". 가격을 모르면 빈 문자열입니다. */
export function formatWon(value?: number | null): string {
  return value != null && Number.isFinite(value) ? `${NUMBER_FORMAT.format(value)}원` : "";
}

/** 1km 미만은 10m 단위 "350m", 10km 미만은 "2.4km", 그 이상은 "12km". 거리를 모르면 빈 문자열입니다. */
export function formatDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)}m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)}km`;
}

/** 가게 분류 이름입니다(shortCategory). 비어 있으면 "맛집"입니다. */
function categoryLabel(category?: string | null): string {
  return shortCategory(category) || "맛집";
}

/** 줄·카드의 "한식 · 350m"처럼 분류 첫 단계만 쓸 때입니다(보드 06-01·09-01·13·14). 비어 있으면 "맛집"입니다. */
export function mainCategory(category?: string | null): string {
  return categoryLabel(category).split(" · ")[0];
}

/**
 * 가게 분류는 제공처가 준 글자 그대로 저장되어 있어(카카오 "음식점 > 카페 > 커피전문점 > 블루보틀"), 화면에서만 줄입니다.
 * ">"로 나눠 맨 앞 "음식점"을 빼고 앞의 두 단계만 "카페 · 커피전문점"처럼 잇습니다. 넷째 단계는 가게 이름(프랜차이즈)일 때가
 * 많아 뺍니다. 띄어쓰기 없는 ">"(네이버 지역 검색 "한식>육류,고기요리")도 같은 규칙으로 읽습니다. 비어 있으면 빈 문자열입니다.
 */
export function shortCategory(category?: string | null): string {
  return (category ?? "")
    .split(">")
    .map((part) => part.trim())
    .filter((part) => part && part !== "음식점")
    .slice(0, 2)
    .join(" · ");
}

/**
 * 낱말 뒤에 "로"/"으로"를 붙입니다(예: 민지로, 준으로, 서울로). 마지막 글자가 한글이 아니면 "(으)로"입니다.
 * 받침이 없거나 ㄹ 받침이면 "로", 그 밖의 받침이면 "으로"입니다. 확인창 버튼("민지로 바꾸기")에 씁니다.
 */
export function withDirectionParticle(word: string): string {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11171) return `${word}(으)로`;
  const finalConsonant = code % 28;
  return `${word}${finalConsonant === 0 || finalConsonant === 8 ? "로" : "으로"}`;
}

/**
 * 낱말 뒤에 "를"/"을"을 붙입니다(예: 민지를, 준을). 받침이 없으면 "를", 있으면 "을"이고, 마지막 글자가 한글이 아니면 "을(를)"입니다.
 * withDirectionParticle과 같은 방식으로 받침을 셉니다. 가입 안내 시트("맛객 민지를 구독할 수 있어요")에 씁니다.
 */
export function withObjectParticle(word: string): string {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11171) return `${word}을(를)`;
  return `${word}${code % 28 === 0 ? "를" : "을"}`;
}
