import { useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import { MY_TASTER_ID, type Place } from "../../models/place";
import { getPlace } from "../../services/places";

type EditableStatus = "idle" | "loading" | "failed" | "loaded";

/**
 * 고칠 내 기록이 있는 장소(#register/<id>)를 맛집 상세로 받습니다. 내 기록 목록은 목록 줄 모양이라(PlaceSummary, 2026-12-22 점검 4번)
 * 메뉴·태그·사진이 없으므로, 상세(서버 PlaceViewLoader.loadDetail, 내 기록은 늘 전체)로 받아 기록 칸을 채웁니다. 내 기록의 작성자
 * ID는 화면 기준(MY_TASTER_ID)으로 바꿉니다. placeId가 없으면(새 기록) 묻지 않습니다.
 */
export function useEditablePlace(placeId: string) {
  const { accessToken, isMyTasterId } = useAppData();
  const [loaded, setLoaded] = useState<{ id: string; place: Place | null; status: EditableStatus } | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!placeId) return;
    let active = true;
    setLoaded({ id: placeId, place: null, status: "loading" });
    getPlace(accessToken, placeId)
      .then((place) => {
        if (!active) return;
        const tasters = place.tasters.map((taster) =>
          isMyTasterId(taster.tasterId) ? { ...taster, tasterId: MY_TASTER_ID } : taster,
        );
        setLoaded({ id: placeId, place: { ...place, tasters }, status: "loaded" });
      })
      .catch(() => {
        if (active) setLoaded({ id: placeId, place: null, status: "failed" });
      });
    return () => {
      active = false;
    };
    // isMyTasterId는 로그인한 계정이 바뀔 때만 바뀌고, 그때는 화면이 새로 열립니다.
  }, [accessToken, placeId, round]);

  const current = loaded?.id === placeId ? loaded : null;
  return {
    place: current?.place ?? undefined,
    status: placeId ? (current?.status ?? "loading") : ("idle" as EditableStatus),
    retry: () => setRound((value) => value + 1),
  };
}
