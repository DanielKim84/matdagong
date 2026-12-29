import { useAppData, type AppData } from "../app/AppData";
import type { SortOrder } from "../models/map";
import { Segmented } from "./ui";

/** 내 위치를 모르는데 가까운순을 고르면 띄우는 안내입니다. 발견 칩 줄의 정렬 칩과 지도 목록 정렬이 함께 씁니다. */
export function explainDistanceSort(notify: AppData["actions"]["notify"]) {
  notify({
    kind: "info",
    title: "내 위치가 필요해요",
    icon: "locate",
    message: "위치 권한을 켜면 가까운순으로 볼 수 있어요.",
  });
}

/**
 * 지도 목록의 정렬 두 칸(보드 06-02의 꽉 찬 알약 탭)입니다. 발견(추천순 · 가까운순)과 내 지도(내 기록 먼저 · 가까운순)가
 * options로 두 칸 이름을 넘겨 함께 씁니다(목록 판 components/MapListSheet).
 * 두 정렬을 나란히 보여 줘 지금 어떤 순서인지, 눌러서 무엇으로 바뀌는지 바로 알 수 있게 합니다.
 * 내 위치를 모르면 가까운순 대신 위치를 켜 달라는 안내를 띄웁니다.
 */
export default function SortToggle({
  sort,
  canSortByDistance,
  onSortChange,
  options,
}: {
  /** 두 칸의 이름(발견 DISCOVER_SORT_OPTIONS · 내 지도 MY_MAP_SORT_OPTIONS) */
  options: { value: SortOrder; label: string }[];
  sort: SortOrder;
  canSortByDistance: boolean;
  onSortChange: (sort: SortOrder) => void;
}) {
  const { actions } = useAppData();

  function choose(next: SortOrder) {
    if (next === "distance" && !canSortByDistance) {
      explainDistanceSort(actions.notify);
      return;
    }
    onSortChange(next);
  }

  return <Segmented<SortOrder> label="목록 정렬" value={sort} options={options} onChange={choose} />;
}
