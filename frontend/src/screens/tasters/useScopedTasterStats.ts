import { useEffect, useState } from "react";
import type { TasterStatsMap } from "../../app/useTasterStats";
import { areaMatchOf } from "../../models/region";
import { getTasterStats, type AreaMatch } from "../../services/places";
import type { Coordinates } from "../../utils/geo";
import type { TasterScope } from "./tasterData";

/** 받을 범위가 없을 때의 빈 숫자(매번 새 Map이면 쓰는 쪽 useMemo가 매번 다시 계산함) */
const NO_STATS: TasterStatsMap = new Map();

/**
 * 맛객 탭 "내 주변"·"내 지역"을 고르면 내 위치·활동 지역을 넣어 맛객별 범위 안 기록 수를 서버에서 받습니다(장소 모듈
 * PlaceBrowseService.tasterStats의 nearbyCount·areaCount). 위치나 지역이 바뀌면 다시 받고, 받는 중이면 null입니다.
 * 전체·여행이거나 보낼 위치·지역이 없으면(시·도를 알 수 없는 지역 이름 등) 받지 않고 빈 숫자를 돌려줍니다(아무도 범위 안 기록이 없음).
 */
export function useScopedTasterStats(
  accessToken: string,
  scope: TasterScope,
  position: Coordinates | null,
  myAreas: string[],
): TasterStatsMap | null {
  const [stats, setStats] = useState<{ key: string; value: TasterStatsMap } | null>(null);
  const areas = myAreas.map(areaMatchOf).filter((area): area is AreaMatch => area !== null);
  const request =
    scope === "NEARBY" && position
      ? { latitude: position.latitude, longitude: position.longitude }
      : scope === "MY_AREA" && areas.length
        ? { areas }
        : null;
  const key = request ? JSON.stringify(request) : "";

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    getTasterStats(accessToken, JSON.parse(key), controller.signal)
      .then((list) => setStats({ key, value: new Map(list.map((item) => [item.tasterId, item])) }))
      .catch(() => {
        // 못 받으면 범위 숫자 없이(아무도 범위에 들지 않음) 보입니다. 다른 범위를 골랐다 돌아오면 다시 받습니다.
        if (!controller.signal.aborted) setStats({ key, value: new Map() });
      });
    return () => controller.abort();
  }, [accessToken, key]);

  if (!key) return NO_STATS;
  return stats && stats.key === key ? stats.value : null;
}
