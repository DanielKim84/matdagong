import { useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import { useMyPlaceChanged } from "../../app/myPlaceChanges";
import { getRecordDays } from "../../services/places";

/**
 * 그 기간(from 이상 to 미만, 기기 시간대의 날 경계, 45일까지)에 날마다 남긴 내 기록 수입니다(서버 MyPlaceService.recordDays). 기록
 * 달력의 기록한 날 표시·나 탭 이번 주 점과 "이번 달 N곳"이 씁니다. 그날 기록 목록은 내 기록 목록(useMyPlaceList RECORD, from·to)으로
 * 따로 받습니다. 내 장소가 바뀌면(app/myPlaceChanges) 다시 받습니다. days는 diary.dayKey → 그날 기록 수, photos는 diary.dayKey → 그날
 * 대표 사진(사진이 있는 날만, 기록 달력 칸에 넣음)입니다.
 */
export function useRecordDays(from: Date, to: Date) {
  const { accessToken } = useAppData();
  const range = `${from.toISOString()}|${to.toISOString()}`;
  const [loaded, setLoaded] = useState<{
    range: string;
    days: Map<string, number>;
    photos: Map<string, string>;
  } | null>(null);
  const [failedRange, setFailedRange] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const [start, end] = range.split("|");
    getRecordDays(accessToken, start, end, controller.signal)
      .then((counts) => {
        // 서버 날짜("2026-03-07")를 화면 날짜 키(diary.dayKey, "2026-3-7")로 바꿉니다.
        const days = new Map<string, number>();
        const photos = new Map<string, string>();
        for (const { day, count, photo } of counts) {
          const [year, month, date] = day.split("-").map(Number);
          const key = `${year}-${month}-${date}`;
          days.set(key, count);
          if (photo) photos.set(key, photo);
        }
        setLoaded({ range, days, photos });
        setFailedRange("");
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedRange(range);
      });
    return () => controller.abort();
  }, [accessToken, range, round]);
  useMyPlaceChanged(() => setRound((value) => value + 1));

  const isLoaded = loaded?.range === range;
  return {
    days: isLoaded ? loaded.days : new Map<string, number>(),
    photos: isLoaded ? loaded.photos : new Map<string, string>(),
    status: isLoaded ? ("loaded" as const) : failedRange === range ? ("failed" as const) : ("loading" as const),
    /** 못 받았을 때 다시 받습니다(나 탭 기록 달력 칸 아래 "다시 불러오기"). */
    retry: () => {
      setFailedRange("");
      setRound((value) => value + 1);
    },
  };
}
