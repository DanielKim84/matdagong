import { DAY_MS, parseTime, startOfDay } from "./format";

/** 날짜 띠 하나와 그 아래 항목입니다. isOlder는 날마다 나누지 않고 한데 묶은 오래된 항목 묶음인지입니다. */
export type DateGroup<T> = { key: string; label: string; isOlder: boolean; items: T[] };

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "11월 25일 (수)" */
function dayTitle(dayStart: number): string {
  const date = new Date(dayStart);
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`;
}

/**
 * 항목을 날짜 띠로 나눕니다(알림 07-03, 최근 본 곳 14-02가 같이 씀). 오늘과 그 앞 dailyPastDays일까지는 날마다
 * "오늘 · 11월 27일 (금)", "어제 · 11월 26일 (목)", "11월 25일 (수)" 띠로 나누고, 그보다 오래됐거나 시각을 모르는 항목은
 * olderLabel 하나로 묶습니다. 넘겨받은 순서(최신순)는 띠 안에서 그대로 둡니다.
 */
export function groupByDay<T>(
  items: T[],
  timeOf: (item: T) => string | null | undefined,
  { dailyPastDays, olderLabel }: { dailyPastDays: number; olderLabel: string },
): DateGroup<T>[] {
  const today = startOfDay();
  const oldestDaily = today - dailyPastDays * DAY_MS;
  const daily = new Map<number, DateGroup<T>>();
  const older: DateGroup<T> = { key: "older", label: olderLabel, isOlder: true, items: [] };
  for (const item of items) {
    const time = parseTime(timeOf(item));
    const dayStart = time === null ? null : startOfDay(new Date(time));
    if (dayStart === null || dayStart < oldestDaily) {
      older.items.push(item);
      continue;
    }
    let group = daily.get(dayStart);
    if (!group) {
      const prefix = dayStart >= today ? "오늘 · " : dayStart >= today - DAY_MS ? "어제 · " : "";
      group = { key: String(dayStart), label: `${prefix}${dayTitle(dayStart)}`, isOlder: false, items: [] };
      daily.set(dayStart, group);
    }
    group.items.push(item);
  }
  return [...[...daily.values()].sort((a, b) => Number(b.key) - Number(a.key)), older].filter(
    (group) => group.items.length > 0,
  );
}

/**
 * 띠(key)마다 항목 수입니다. 목록은 20개씩(useListPage) 보여 줘도 띠의 "N곳"은 전체 수로 세도록, 보여 준 만큼이 아니라 전체 목록을
 * 같은 함수(groupByPeriod·groupByDay)로 나눈 띠를 넘깁니다. 기록할 곳 · 내 맛집 모음 · 별로였던 곳 · 최근 본 곳이 씁니다.
 */
export function countByGroup<T>(groups: DateGroup<T>[]): Record<string, number> {
  return Object.fromEntries(groups.map((group) => [group.key, group.items.length]));
}

/** 내 장소 목록(가볼 곳 · 내 기록 · 기록할 곳 · 별로였던 곳)의 기간입니다(보드 13-03 "오늘 | 최근 7일 | 그 전"). */
export const PERIODS = ["오늘", "최근 7일", "그 전"] as const;
export type Period = (typeof PERIODS)[number];

/**
 * 기기 시간대의 자정으로 나눈 기간입니다. 최근 7일은 오늘을 포함한 7일 가운데 오늘(따로 묶음)을 뺀 6일입니다.
 * 시각을 모르는 항목(방금 하트해 아직 다시 받지 않은 곳)은 지금 한 일로 보고 오늘에 둡니다.
 */
export function periodOf(value: string | null | undefined, now = new Date()): Period {
  const time = parseTime(value);
  const today = startOfDay(now);
  if (time === null || time >= today) return "오늘";
  return time >= today - 6 * DAY_MS ? "최근 7일" : "그 전";
}

/**
 * 내 장소 목록을 기간 띠("오늘 · 11월 27일 (금)", "최근 7일", "그 전")로 나눕니다. 넘겨받은 순서(최신순)는 띠 안에서 그대로 두고,
 * 항목이 없는 기간은 뺍니다. 알림·최근 본 곳은 날마다 나누는 groupByDay를 씁니다.
 */
export function groupByPeriod<T>(items: T[], timeOf: (item: T) => string | null | undefined): DateGroup<T>[] {
  const today = startOfDay();
  return PERIODS.map((period) => ({
    key: period,
    label: period === "오늘" ? `오늘 · ${dayTitle(today)}` : period,
    isOlder: period === "그 전",
    items: items.filter((item) => periodOf(timeOf(item)) === period),
  })).filter((group) => group.items.length > 0);
}
