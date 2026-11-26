import { useEffect, useState } from "react";
import { currentPosition, RECENT_POSITION_MS, type Coordinates } from "../utils/geo";
import { useLocationPermission } from "./useLocationPermission";

/**
 * 위치 권한이 이미 허용된 때만 최근 위치를 한 번 읽습니다(권한을 새로 묻지 않음). 모르면 null입니다.
 * 맛집 상세 거리(usePlaceDistance)와 최근 본 곳 줄의 거리(보드 14-02)가 함께 씁니다.
 */
export function useGrantedPosition(): Coordinates | null {
  const permission = useLocationPermission();
  const [position, setPosition] = useState<Coordinates | null>(null);
  useEffect(() => {
    if (permission !== "granted") return;
    let active = true;
    currentPosition(RECENT_POSITION_MS).then(
      (found) => {
        if (active) setPosition(found);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [permission]);
  return position;
}
