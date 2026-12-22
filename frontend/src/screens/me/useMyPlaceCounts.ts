import { useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import { useMyPlaceChanged } from "../../app/myPlaceChanges";
import { getMyPlaceCounts, type MyPlaceCounts } from "../../services/places";

/**
 * 나 탭 숫자 칸·바로 가기 줄과 내 지도 세 칸의 수입니다(서버 MyPlaceService.counts). 화면을 열 때 받고, 내 장소 한 곳이 바뀌면
 * (app/myPlaceChanges) 수만 다시 받습니다. 받기 전이나 실패했으면 counts는 null입니다.
 */
export function useMyPlaceCounts() {
  const { accessToken } = useAppData();
  const [counts, setCounts] = useState<MyPlaceCounts | null>(null);
  const [status, setStatus] = useState<"loading" | "failed" | "loaded">("loading");
  const [round, setRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getMyPlaceCounts(accessToken, controller.signal)
      .then((next) => {
        setCounts(next);
        setStatus("loaded");
      })
      .catch(() => {
        // 이미 받은 수가 있으면 그대로 두고, 처음 받기가 실패한 때만 실패로 둡니다.
        if (!controller.signal.aborted) setStatus((current) => (current === "loaded" ? current : "failed"));
      });
    return () => controller.abort();
  }, [accessToken, round]);
  useMyPlaceChanged(() => setRound((value) => value + 1));
  return { counts, status, retry: () => setRound((value) => value + 1) };
}
