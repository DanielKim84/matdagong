import { useEffect, useState, type CSSProperties } from "react";

/** 화면 시안(보드)의 기준 크기입니다. 이보다 큰 기기에서는 같은 비율로 키워 아래가 비거나 글자가 작아 보이지 않게 합니다. */
const BASE_WIDTH = 390;
const BASE_HEIGHT = 844;
const MAX_ZOOM = 1.3;
/** 넓은 화면에서는 앱이 테두리 있는 틀(app.css, 위아래 16px 여백) 안에 그려집니다. */
const FRAMED_MIN_WIDTH = 700;
const FRAME_GAP = 32;

function appWidth(): number {
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-width"));
  return Number.isFinite(value) && value > 0 ? value : 430;
}

function fitZoom(): number {
  const width = Math.min(window.innerWidth, appWidth());
  const height = window.innerHeight - (window.innerWidth >= FRAMED_MIN_WIDTH ? FRAME_GAP : 0);
  const zoom = Math.min(width / BASE_WIDTH, height / BASE_HEIGHT);
  return Math.round(Math.min(MAX_ZOOM, Math.max(1, zoom)) * 100) / 100;
}

/**
 * 소개·가입처럼 한 화면에 다 보여야 하는 화면을 기기 크기에 맞춰 통째로 키우는 style입니다(CSS zoom, 1~1.3배).
 * 가로·세로 중 덜 남는 쪽 비율로 키워 넘치지 않고, 높이는 onboarding.css가 --fit-zoom으로 나눠 화면에 딱 맞춥니다.
 * 지도처럼 좌표를 쓰는 화면에는 쓰지 않습니다.
 */
export function useFitZoom(): CSSProperties {
  const [zoom, setZoom] = useState(fitZoom);
  useEffect(() => {
    const update = () => setZoom(fitZoom());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return { zoom, "--fit-zoom": zoom } as CSSProperties;
}
