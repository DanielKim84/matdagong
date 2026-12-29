import { useEffect, useMemo, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import MapCanvas from "../../components/MapCanvas";
import { EmptyState, SectionHead } from "../../components/ui";
import type { FitRequest, MapMarker } from "../../models/map";
import type { MapKind, Taster } from "../../models/place";
import type { MapArea } from "../../services/places";
import { formatNumber } from "../../utils/format";
import { mapBoundsOf } from "../discover/mapBounds";
import { useTasterPins } from "./useTasterPins";

/** 장소를 모두 감싸는 범위의 두 모서리(한 곳뿐이면 한 점)로 지도를 맞출 요청을 만듭니다. */
function fitOf(bounds: MapArea, requestId: number): FitRequest {
  const corners = [
    { latitude: bounds.south, longitude: bounds.west },
    { latitude: bounds.north, longitude: bounds.east },
  ];
  const isOnePoint = bounds.south === bounds.north && bounds.west === bounds.east;
  return { points: isOnePoint ? corners.slice(0, 1) : corners, requestId };
}

/**
 * 맛객 프로필의 "맛집 지도"(보드에 없는 칸, 2026-12-28: 보드 적용 전 맛집 지도를 되살림): 그 맛객이 공개로 기록한 맛집을 핀으로 보여
 * 줍니다. 처음에는 기록한 곳이 모두 보이게 맞추고(내 위치로 옮기지 않음), 제목 오른쪽 "전체 보기"로 다시 맞춥니다. 지도 오른쪽 아래
 * "내 위치" 버튼은 발견 지도처럼 내 주변으로 옮깁니다. 핀을 누르면 그 맛집 상세로 갑니다. 핀은 서버가 지도 범위·배율에 맞춰 나눠
 * 보냅니다(useTasterPins, 많으면 묶음 마커). 핀 모양은 발견 지도와 같습니다: 내 프로필은 내 기록, 구독한 맛객은 구독, 그 밖은 다른
 * 맛객 핀에 그 맛객 얼굴. 기록한 곳이 없으면 그리지 않습니다.
 *
 * @param tasterId 핀을 물을 계정 ID(내 프로필은 내 계정 ID). null이면 그리지 않습니다.
 */
export default function TasterMapCard({
  taster,
  tasterId,
  isOwn,
}: {
  taster: Taster;
  tasterId: string | null;
  isOwn: boolean;
}) {
  const app = useAppData();
  const [mapView, setMapView] = useState<{ area: MapArea; zoomLevel: number } | null>(null);
  const [fit, setFit] = useState<FitRequest | null>(null);
  const { pins, isFailed, retry } = useTasterPins({
    accessToken: app.accessToken,
    tasterId,
    area: mapView?.area ?? null,
    zoomLevel: mapView?.zoomLevel ?? 0,
  });
  const bounds = pins?.bounds ?? null;
  const boundsKey = bounds ? JSON.stringify(bounds) : "";
  // 감싸는 범위를 처음 받았을 때 한 번 지도를 맞춥니다. 그 뒤에는 사용자가 옮긴 지도를 되돌리지 않습니다.
  useEffect(() => {
    if (boundsKey) setFit((current) => current ?? fitOf(JSON.parse(boundsKey) as MapArea, 1));
  }, [boundsKey]);

  const kind: MapKind = isOwn ? "own" : tasterId && app.subscriptionIds.includes(tasterId) ? "subscribed" : "other";
  const markers = useMemo<MapMarker[]>(
    () =>
      (pins?.pins ?? []).map((pin) => ({
        ...pin,
        kind,
        face: { name: taster.tasterName, avatar: taster.avatar ?? "", avatarVariant: taster.avatarVariant },
      })),
    [pins, kind, taster.tasterName, taster.avatar, taster.avatarVariant],
  );

  if (!tasterId) return null;
  if (isFailed)
    return (
      <section className="r-tasters-section" aria-labelledby="taster-map-title">
        <SectionHead title="맛집 지도" titleId="taster-map-title" />
        <EmptyState
          tone="error"
          title="맛집 지도를 불러오지 못했어요"
          message={RETRY_LATER_MESSAGE}
          action={{ label: "다시 불러오기", onClick: retry }}
        />
      </section>
    );
  // 아직 못 받았거나 기록한 곳이 없으면 칸을 두지 않습니다.
  if (!pins || !bounds) return null;

  return (
    <section className="r-tasters-section" aria-labelledby="taster-map-title">
      <SectionHead title={`맛집 지도 ${formatNumber(pins.totalCount)}곳`} titleId="taster-map-title">
        <button
          type="button"
          className="r-text-button"
          onClick={() => setFit((current) => fitOf(bounds, (current?.requestId ?? 0) + 1))}
        >
          전체 보기
        </button>
      </SectionHead>
      <div className="r-map-card r-tasters-map">
        <MapCanvas
          markers={markers}
          clusters={pins.clusters}
          fitRequest={fit}
          restoreCamera={false}
          startsAtPosition={false}
          onBoundsChange={(next, _isFocusMove, _isUserMove, zoomLevel) =>
            setMapView({ area: mapBoundsOf(next), zoomLevel })
          }
          onSelect={(placeId) => go("place", placeId)}
        />
      </div>
      <p className="r-tasters-map__hint">핀을 누르면 맛집 상세로 가요.</p>
    </section>
  );
}
