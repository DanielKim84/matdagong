import { useEffect, useState } from "react";
import { getLegalDongRegions } from "../services/regions";
import type { RegionData } from "../models/region";

/**
 * 법정동 지역 목록을 한 번 불러옵니다. 프로필의 활동 지역 고르기와 발견의 지역 선택(보드 05-02)이 함께 씁니다.
 * 못 받았으면 retry로 다시 받습니다.
 */
export function useRegionCatalog() {
  const [regions, setRegions] = useState<RegionData[]>([]);
  const [hasCatalogError, setHasCatalogError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    setHasCatalogError(false);
    getLegalDongRegions()
      .then((loaded) => {
        if (active) setRegions(loaded);
      })
      .catch(() => {
        if (active) setHasCatalogError(true);
      });
    return () => {
      active = false;
    };
  }, [retryCount]);

  return { regions, hasCatalogError, retry: () => setRetryCount((current) => current + 1) };
}
