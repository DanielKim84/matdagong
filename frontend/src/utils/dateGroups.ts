import { DAY_MS, formatDayWithWeekday, parseTime, startOfDay } from "./format";

/** 날짜 띠 하나와 그 아래 항목입니다. isOlder는 날마다 나누지 않고 한데 묶은 오래된 항목 묶음인지입니다. */
export type DateGroup<T> = { key: string; label: string; isOlder: boolean; items: T[] };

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
      group = { key: String(dayStart), label: `${prefix}${formatDayWithWeekday(dayStart)}`, isOlder: false, items: [] };
      daily.set(dayStart, group);
    }
    group.items.push(item);
  }
  return [...[...daily.values()].sort((a, b) => Number(b.key) - Number(a.key)), older].filter(
    (group) => group.items.length > 0,
  );
}

/**
 * 기기 시간대 이름(IANA, 예: Asia/Seoul)입니다. 서버가 날마다 수(dayCounts)를 기기 자정으로 나누도록 목록 요청에 함께 보냅니다(알림함
 * services/community, 내 장소 목록·기록 달력 services/places).
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** 기기 시간대의 날짜 글자("2026-12-18")입니다. 서버가 기기 시간대로 센 날마다 수(알림함 dayCounts)와 짝을 맞출 때 씁니다. */
export function localDayKey(value: string | null | undefined): string | null {
  const time = parseTime(value);
  if (time === null) return null;
  const date = new Date(time);
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * 서버가 센 날마다 수(기기 시간대 날짜 → 수)를 groupByDay와 같은 띠(key)로 모아 더합니다. 서버가 목록을 나눠 줘도(알림함 · 최근 본 곳
 * 20개씩) 띠의 "N개"·"지난 알림 N개"를 받은 만큼이 아니라 전체 수로 보여 주려고 씁니다. totalCount를 주면 오래된 띠(older)는 전체 수에서
 * 날마다 띠를 뺀 수입니다.
 */
export function countByDayGroups(
  dayCounts: { day: string; count: number }[],
  options: { dailyPastDays: number; olderLabel: string },
  totalCount?: number,
): Record<string, number> {
  // "2026-12-18T00:00:00"처럼 시차 없는 글자는 기기 시간대의 그날 자정으로 읽힙니다.
  const groups = groupByDay(dayCounts, (entry) => `${entry.day}T00:00:00`, options);
  const counts: Record<string, number> = Object.fromEntries(
    groups.map((group) => [group.key, group.items.reduce((sum, entry) => sum + entry.count, 0)]),
  );
  // 서버가 날마다 수를 최근 기간만 보내는 목록(내 장소, LIST_RULES.dayBandPastDays)은 오래된 띠를 전체 수에서 뺀 수로 셉니다.
  if (totalCount !== undefined) {
    const daily = groups.filter((group) => !group.isOlder).reduce((sum, group) => sum + counts[group.key], 0);
    counts.older = Math.max(0, totalCount - daily);
  }
  return counts;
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
 * 기간의 시작·끝 시각(ISO-8601, from 이상 to 미만, 없으면 끝없음)입니다. 서버 목록이 기간 탭(기록할 곳 "오늘 | 최근 7일 | 그 전")으로
 * 거를 때 씁니다(MyPlaceService.list from·to). periodOf와 같은 경계입니다.
 */
export function periodRange(period: Period, now = new Date()): { from: string | null; to: string | null } {
  const today = startOfDay(now);
  const weekStart = today - 6 * DAY_MS;
  const iso = (time: number) => new Date(time).toISOString();
  if (period === "오늘") return { from: iso(today), to: null };
  if (period === "최근 7일") return { from: iso(weekStart), to: iso(today) };
  return { from: null, to: iso(weekStart) };
}

/**
 * 내 장소 목록을 기간 띠("오늘 · 11월 27일 (금)", "최근 7일", "그 전")로 나눕니다. 넘겨받은 순서(최신순)는 띠 안에서 그대로 두고,
 * 항목이 없는 기간은 뺍니다. 알림·최근 본 곳은 날마다 나누는 groupByDay를 씁니다.
 */
export function groupByPeriod<T>(items: T[], timeOf: (item: T) => string | null | undefined): DateGroup<T>[] {
  const today = startOfDay();
  return PERIODS.map((period) => ({
    key: period,
    label: period === "오늘" ? `오늘 · ${formatDayWithWeekday(today)}` : period,
    isOlder: period === "그 전",
    items: items.filter((item) => periodOf(timeOf(item)) === period),
  })).filter((group) => group.items.length > 0);
}

/**
 * 서버가 센 날마다 수(dayCounts, 최근 LIST_RULES.dayBandPastDays일)를 기간 띠(groupByPeriod의 key: 오늘 · 최근 7일 · 그 전)로 더합니다.
 * 내 장소 목록(가볼 곳 · 내 기록 · 기록할 곳 · 별로였던 곳)을 서버가 20곳씩 나눠 줘도 띠의 "N곳"을 전체 수로 보여 주려고 씁니다.
 * "그 전"은 날마다 수에 없는 오래된 줄이라 전체 수(totalCount)에서 뺍니다.
 */
export function countByPeriodGroups(
  dayCounts: { day: string; count: number }[],
  totalCount: number,
): Record<Period, number> {
  const counts: Record<Period, number> = { 오늘: 0, "최근 7일": 0, "그 전": 0 };
  // "2026-12-18T00:00:00"처럼 시차 없는 글자는 기기 시간대의 그날 자정으로 읽힙니다.
  dayCounts.forEach((entry) => {
    const period = periodOf(`${entry.day}T00:00:00`);
    if (period !== "그 전") counts[period] += entry.count;
  });
  counts["그 전"] = Math.max(0, totalCount - counts["오늘"] - counts["최근 7일"]);
  return counts;
}
