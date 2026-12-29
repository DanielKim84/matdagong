import { useState } from "react";
import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import Sheet from "../../components/Sheet";
import TasteScore from "../../components/TasteScore";
import TasterAvatar from "../../components/TasterAvatar";
import { Segmented } from "../../components/ui";
import { isMyTaster } from "../../models/place";
import { compareByTrust } from "../../models/trust";
import { formatDotDate, parseTime } from "../../utils/format";
import type { PlaceRecord } from "./placeRecords";

type SortOrder = "recommended" | "trust" | "recent";

const TASTER_SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "recommended", label: "추천순" },
  { value: "trust", label: "신뢰·취향순" },
  { value: "recent", label: "최근 기록순" },
];

/** 이름 찾기 칸은 맛객이 이만큼 넘을 때만 보여 줍니다(몇 명뿐이면 훑어보는 편이 빠름). */
const SEARCH_MIN_COUNT = 10;

function sortRecords(records: PlaceRecord[], order: SortOrder): PlaceRecord[] {
  // 추천순은 상세가 정한 순서(내 기록 → 구독 중 → 신뢰·취향, placeRecords) 그대로입니다.
  if (order === "recommended") return records;
  return [...records].sort((left, right) =>
    order === "trust"
      ? compareByTrust(left, right)
      : (parseTime(right.recordedAt) ?? 0) - (parseTime(left.recordedAt) ?? 0),
  );
}

/**
 * 맛집 상세 "맛객의 추천 이유"의 "이 맛집을 기록한 맛객 N명 모두 보기"로 여는 전체 맛객 목록입니다(2026-12-18 사용자 결정, 리뉴얼 전
 * 목록 시트를 되살림). ‹ › 로 한 명씩 넘기지 않고 누가 기록했는지 한눈에 보고 골라 볼 수 있게 합니다. 기록이 많아도 누구도 빼지 않습니다
 * (서버 PlaceViewLoader.DETAIL_FULL_RECORDS). 정렬·이름 찾기로 고르고, 고르면 닫히며 그 맛객의 기록으로 바뀝니다.
 */
export default function PlaceTasterListSheet({
  records,
  selectedId,
  onSelect,
  onClose,
}: {
  records: PlaceRecord[];
  selectedId: string;
  onSelect: (tasterId: string) => void;
  onClose: () => void;
}) {
  const { subscriptionIds } = useAppData();
  const [order, setOrder] = useState<SortOrder>("recommended");
  const [query, setQuery] = useState("");
  const keyword = query.trim().toLowerCase();
  const shown = sortRecords(records, order).filter(
    (record) => !keyword || record.tasterName.toLowerCase().includes(keyword),
  );

  function select(tasterId: string) {
    onSelect(tasterId);
    onClose();
  }

  return (
    <Sheet title={`이 맛집을 기록한 맛객 ${records.length}명`} onClose={onClose} className="r-place-taster-sheet">
      <Segmented value={order} options={TASTER_SORT_OPTIONS} onChange={setOrder} label="맛객 정렬" variant="pills" />
      {records.length > SEARCH_MIN_COUNT && (
        <label className="r-place-taster-sheet__search">
          <Icon name="search" />
          <span className="visually-hidden">맛객 이름 찾기</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="맛객 이름 찾기"
          />
        </label>
      )}
      {shown.length > 0 ? (
        <ul className="r-place-taster-sheet__list">
          {shown.map((record) => {
            const isSelected = record.tasterId === selectedId;
            const isMine = isMyTaster(record);
            const isSubscribed = !isMine && subscriptionIds.includes(record.tasterId);
            const photoCount = record.photos?.length ?? 0;
            const summary = [
              record.recordedAt && `${formatDotDate(record.recordedAt)} 기록`,
              photoCount > 0 && `사진 ${photoCount}장`,
              isSubscribed && "구독 중",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={record.tasterId}>
                <button
                  type="button"
                  className={`r-place-taster-sheet__row ${isSelected ? "is-selected" : ""}`}
                  aria-current={isSelected}
                  onClick={() => select(record.tasterId)}
                >
                  <TasterAvatar taster={record} />
                  <span className="r-place-taster-sheet__copy">
                    <b className="r-place-taster-sheet__name">{isMine ? "내 기록" : record.tasterName}</b>
                    {/* 칩을 이름 옆에 두면 긴 이름이 잘리므로 아랫줄에 한 칩(신뢰가 있으면 신뢰, 없으면 취향)만 둡니다(맛객 목록 줄과 같은 규칙). */}
                    <span className="r-place-taster-sheet__meta">
                      {!isMine && <TasteScore taster={record} isCompact />}
                      {summary && <small>{summary}</small>}
                    </span>
                  </span>
                  {isSelected ? <em className="r-place-taster-sheet__now">보는 중</em> : <Icon name="chevron" />}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="r-place-taster-sheet__empty">‘{query.trim()}’ 맛객을 찾지 못했어요.</p>
      )}
    </Sheet>
  );
}
