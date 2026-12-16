import { useEffect, useState } from "react";
import type { Place } from "../../models/place";
import { getPublicTasterPlaces, getTasterPlaces } from "../../services/places";

type TasterPlacesStatus = "loading" | "failed" | "loaded";

/**
 * 그 맛객이 공개로 기록한 장소를 서버에서 받습니다(장소 모듈 PlaceBrowseService.byTaster, 2026-12-14 모든 장소를 받아 화면에서
 * 고르던 것을 나눔). 맛객 프로필·추천 맛객 미리 보기가 씁니다. tasterId가 null이면(내 프로필 등) 받지 않습니다.
 */
export function useTasterPlaces(accessToken: string, tasterId: string | null) {
  const [result, setResult] = useState<{ tasterId: string; places: Place[]; status: TasterPlacesStatus } | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!tasterId) return;
    const controller = new AbortController();
    setResult({ tasterId, places: [], status: "loading" });
    // 토큰이 빈 값이면(로그인 없이 보기, app/GuestApp) 로그인 없이 여는 공개 주소로 받습니다.
    (accessToken
      ? getTasterPlaces(accessToken, tasterId, controller.signal)
      : getPublicTasterPlaces(tasterId, controller.signal)
    )
      .then((places) => setResult({ tasterId, places, status: "loaded" }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ tasterId, places: [], status: "failed" });
      });
    return () => controller.abort();
  }, [accessToken, tasterId, round]);

  const current = result?.tasterId === tasterId ? result : null;
  return {
    places: current?.places ?? [],
    status: current?.status ?? "loading",
    retry: () => setRound((value) => value + 1),
  };
}
