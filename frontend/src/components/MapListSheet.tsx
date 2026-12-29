import type { ReactNode } from "react";
import type { useListSheet } from "../hooks/useListSheet";
import type { SortOrder } from "../models/map";
import Icon from "./Icon";
import SortToggle from "./SortToggle";

/**
 * 발견 · 내 지도의 지도 아래 "위로 끌어올리는 목록 판"입니다(자리·끌기는 hooks/useListSheet, 모양은 discover.css .r-discover-sheet).
 * 머리에 손잡이 · "지도에 보이는 곳 N곳" · (내 지도는 "장소 검색") · "모두 보기 / 접기"를 두고, 올렸을 때만 정렬 두 칸(SortToggle)을
 * 보여 줍니다. 목록은 children으로 받습니다. 두 화면이 같은 덩어리를 따로 그리던 것을 하나로 모았습니다.
 */
export default function MapListSheet({
  listSheet,
  label,
  count,
  titleAction,
  sortOptions,
  sort,
  canSortByDistance,
  onSortChange,
  children,
}: {
  listSheet: ReturnType<typeof useListSheet>;
  /** 화면 읽기용 이름("지도에 보이는 맛집") */
  label: string;
  /** "지도에 보이는 곳 N곳"의 수(서버가 센 값) */
  count: number;
  /** 제목과 "모두 보기" 사이에 둘 버튼(내 지도 "장소 검색") */
  titleAction?: ReactNode;
  sortOptions: { value: SortOrder; label: string }[];
  sort: SortOrder;
  canSortByDistance: boolean;
  onSortChange: (sort: SortOrder) => void;
  children: ReactNode;
}) {
  const isUp = listSheet.state === "expanded";
  return (
    <section
      className={`r-discover__list r-discover-sheet is-${listSheet.state} ${listSheet.isReady ? "is-ready" : ""}`}
      aria-label={label}
      ref={listSheet.sheet}
      {...listSheet.handlers}
    >
      <div className="r-discover-sheet__head" ref={listSheet.head}>
        <span className="r-discover-sheet__grip" aria-hidden="true" />
        <div className="r-discover-sheet__title">
          <h3>
            지도에 보이는 곳 <b>{count}곳</b>
          </h3>
          {titleAction}
          <button type="button" className="r-text-button" onClick={listSheet.toggle} aria-expanded={isUp}>
            {isUp ? "접기" : "모두 보기"}
            <Icon name="chevron-down" />
          </button>
        </div>
        {isUp && (
          <SortToggle
            options={sortOptions}
            sort={sort}
            canSortByDistance={canSortByDistance}
            onSortChange={onSortChange}
          />
        )}
      </div>
      <div className="r-discover-sheet__body" ref={listSheet.body}>
        {children}
      </div>
    </section>
  );
}
