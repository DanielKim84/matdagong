import { REGION_RULES } from "./appRules";

/** 법정동 지역 목록(public/data/kr-legal-dong.json)의 시·도 한 칸입니다. */
export type RegionData = { name: string; districts: { name: string; dongs: string[] }[] };

/**
 * 시·도 공식 이름(법정동 목록·활동 지역)을 지도 칩에 쓰는 짧은 이름으로 바꾸는 표입니다. 카카오 주소는 처음부터 짧은
 * 이름("서울", "경기")이나 공식 이름으로 오므로 둘 다 알아봅니다. 이름 짝과 순서는 shared/app-rules.json region 한 곳에 두고
 * 서버 맛객 검색(짧은 시·도 이름으로도 찾음)과 함께 씁니다.
 */
const SIDO_SHORT_NAMES: Record<string, string> = Object.fromEntries(
  REGION_RULES.sidoNames.map((name, index) => [name, REGION_RULES.sidoShortNames[index]]),
);
const SIDO_SHORT_SET = new Set(Object.values(SIDO_SHORT_NAMES));

/** 시·도를 늘어놓을 순서(서울 → 광역시 → 도 → 제주, 위 표 순서)에서의 자리입니다. 표에 없으면 맨 뒤입니다. */
export function sidoOrder(name: string): number {
  const index = Object.keys(SIDO_SHORT_NAMES).indexOf(name);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

/** 주소·활동 지역 문자열의 첫 단어를 짧은 시·도 이름(서울, 경기, 제주 …)으로 바꿉니다. 시·도가 아니면 null입니다. */
export function shortSidoName(text: string | null | undefined): string | null {
  const first = text?.trim().split(/\s+/)[0] ?? "";
  return SIDO_SHORT_NAMES[first] ?? (SIDO_SHORT_SET.has(first) ? first : null);
}

/**
 * 활동 지역 한 곳의 짧은 이름표입니다(프로필 편집 칩, 맛객 목록). 시·도만 고른 곳은 "서울", 그 아래까지 고른 곳은
 * 맨 끝 이름("마포구", "연남동")입니다. 저장 값은 법정동 공식 이름을 공백으로 이은 한 줄("서울특별시 마포구 연남동")입니다.
 */
export function regionLabel(region: string): string {
  const parts = region.trim().split(/\s+/);
  if (parts.length === 1) return shortSidoName(parts[0]) ?? parts[0];
  return parts[parts.length - 1];
}

/**
 * 활동 지역 한 곳을 서버가 주소·다른 활동 지역과 견줄 모양으로 바꿉니다(맛객 탭 내 지역, 서버 PlaceDirectory.AreaMatch·TasterQuery).
 * 시·도는 짧은 이름과 공식 이름을 모두 넘기고, 그 아래 이름(시·군·구, 읍·면·동)은 주소 낱말에 모두 있어야 합니다. 시·도가 아니면 null입니다.
 */
export function areaMatchOf(region: string): { sidoNames: string[]; parts: string[] } | null {
  const regionParts = region.trim().split(/\s+/);
  const sido = shortSidoName(regionParts[0]);
  if (!sido) return null;
  const longNames = Object.keys(SIDO_SHORT_NAMES).filter((name) => SIDO_SHORT_NAMES[name] === sido);
  return { sidoNames: [sido, ...longNames], parts: regionParts.slice(1) };
}
