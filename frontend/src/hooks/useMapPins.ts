import { useEffect, useRef, useState } from "react";
import type { Coordinates, GeoBounds } from "../utils/geo";

/** 지도를 끌다 멈춘 뒤 이만큼 기다렸다가 새 범위로 묻습니다(끄는 동안 요청이 쏟아지지 않게). 지도 핀과 지도 아래 목록이 같은 값을 씁니다. */
export const AREA_DEBOUNCE_MS = 300;
/**
 * 핀은 보이는 지도 범위를 사방으로 이만큼(범위 폭·높이에 대한 비율) 넓혀 받습니다. 지도를 조금 움직이면 이미 받은 범위 안이라 다시
 * 받지 않고, 화면 끝에 걸친 가게도 미리 받아 둡니다.
 */
const PIN_MARGIN_RATIO = 0.5;

/** 요청 열쇠가 지도를 아주 조금 움직이거나 위치가 몇 미터 바뀔 때마다 달라지지 않도록 좌표를 줄여 둡니다. */
function rounded(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

/** 지도 범위 좌표를 줄여 둡니다(목록·핀 요청 열쇠). */
export function roundedArea(area: GeoBounds): GeoBounds {
  return {
    south: rounded(area.south, 5),
    west: rounded(area.west, 5),
    north: rounded(area.north, 5),
    east: rounded(area.east, 5),
  };
}

/**
 * 내 위치를 약 100m 단위로 줄입니다(가까운순·같은 단계 안 거리 정렬에 충분하고, 걷는 동안 목록을 계속 다시 받지 않음). 발견 목록과
 * 내 지도 목록의 가까운순이 같은 기준을 씁니다.
 */
export function roundedPosition(position: Coordinates): Coordinates {
  return { latitude: rounded(position.latitude, 3), longitude: rounded(position.longitude, 3) };
}

/** 핀을 받을 범위: 보이는 범위를 사방으로 PIN_MARGIN_RATIO만큼 넓힙니다. */
export function withMargin(area: GeoBounds): GeoBounds {
  const latMargin = (area.north - area.south) * PIN_MARGIN_RATIO;
  const lngMargin = (area.east - area.west) * PIN_MARGIN_RATIO;
  return {
    south: area.south - latMargin,
    west: area.west - lngMargin,
    north: area.north + latMargin,
    east: area.east + lngMargin,
  };
}

/**
 * 지도 핀·묶음을 서버에서 받는 공용 뼈대입니다(발견 useDiscoverPins · 내 지도 useMyPins · 맛객 프로필 맛집 지도 useTasterPins).
 * 화면마다 다른 것은 요청 값(request)과 받기 함수(fetchPins)뿐이고, 아래 규칙은 같습니다.
 *
 * - request가 바뀌면(JSON으로 견줌) debounceMs만큼 기다렸다가 묻고, 그사이 또 바뀌면 앞 요청은 버립니다. null이면 묻지 않습니다.
 * - request를 함수로 주면 마지막으로 받은 요청(loaded)을 보고 정합니다. 받아 둔 범위 안이면 같은 요청을 돌려줘 다시 받지 않게 할 때
 *   씁니다(발견).
 * - keepKey가 같은 동안에는 새 핀이 올 때까지 이전 핀을 그대로 둡니다(지도만 움직였을 때 핀이 사라졌다 나타나지 않게). keepKey가
 *   바뀌면(갈래 칩·거르기·맛객) 이전 핀을 두지 않습니다(다른 조건의 핀이 잠깐 보이지 않게).
 * - 지금 요청이 실패하면 isFailed입니다. 이전 핀은 그대로 두므로, 화면은 핀이 없을 때는 실패 화면을, 있을 때는 작은 안내를 띄웁니다.
 *   retry로 같은 요청을 다시 보냅니다.
 */
export function useMapPins<Request, Pins>({
  request,
  keepKey,
  fetchPins,
  debounceMs = AREA_DEBOUNCE_MS,
}: {
  request: Request | null | ((loaded: Request | null) => Request | null);
  keepKey: string;
  fetchPins: (request: Request, signal: AbortSignal) => Promise<Pins>;
  debounceMs?: number;
}) {
  const [loaded, setLoaded] = useState<{ key: string; keepKey: string; request: Request; pins: Pins } | null>(null);
  const [failedKey, setFailedKey] = useState("");
  const [round, setRound] = useState(0);
  const kept = loaded?.keepKey === keepKey ? loaded : null;
  const next =
    typeof request === "function"
      ? (request as (loaded: Request | null) => Request | null)(kept?.request ?? null)
      : request;
  const requestJson = next ? JSON.stringify(next) : "";
  const key = requestJson && `${round}|${keepKey}|${requestJson}`;
  // 받기 함수와 keepKey는 그릴 때마다 새로 만들어져도 다시 묻지 않게 ref로 읽습니다(다시 묻는 기준은 key 하나).
  const latest = useRef({ fetchPins, keepKey });
  latest.current = { fetchPins, keepKey };

  useEffect(() => {
    if (!key || loaded?.key === key) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      const sent = JSON.parse(requestJson) as Request;
      const sentKeepKey = latest.current.keepKey;
      latest.current
        .fetchPins(sent, controller.signal)
        .then((pins) => {
          setLoaded({ key, keepKey: sentKeepKey, request: sent, pins });
          setFailedKey("");
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailedKey(key);
        });
    }, debounceMs);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
    // key가 요청 값을 모두 담습니다.
  }, [key]);

  return {
    /** 지금 조건(keepKey)으로 받은 핀. 아직 못 받았으면 null */
    pins: kept ? kept.pins : null,
    /** 지금 요청이 실패했는지(이전 핀은 그대로 둠) */
    isFailed: !!key && failedKey === key,
    retry: () => setRound((value) => value + 1),
  };
}
