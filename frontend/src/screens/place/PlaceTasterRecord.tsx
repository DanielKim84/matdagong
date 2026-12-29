import { useAppData } from "../../app/AppData";
import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import HashTag from "../../components/HashTag";
import { Skeleton } from "../../components/ui";
import { splitReason } from "../../models/recordReason";
import { formatDotDate, formatRelativeTime } from "../../utils/format";
import { recordTagGroups, type PlaceRecord } from "./placeRecords";

/**
 * 고른 맛객 한 명의 추천 이유 본문(보드 09-02): 굵은 한 줄 추천(따옴표), 기록한 때("어제 기록 · 2026.12.27", 일주일이 지나면 날짜만 —
 * 보드에는 없지만 언제 적 추천인지 알 수 있게 2026-12-28에 되살림), 자세한 이야기 문단, "이런 스타일이에요"(묶음마다 테두리 상자에
 * 분류 색 원 아이콘 · 묶음 이름 · 코랄 "N개" · 공용 태그 칩 HashTag)입니다. 누구의 기록인지는 위 맛객 바꾸기 줄(PlaceTasterSwitcher)이,
 * 대표 메뉴는 PlaceMenus가, 매장 이용 정보는 위치 칸의 "맛객이 남긴 이용 정보"가 보여 줍니다. 맛객끼리 섞지 않습니다.
 * 맛객이 많아 태그를 빼고 받은 기록(record.partial)이면 다시 받는 동안 태그 자리를 비워 두고(loadState "loading"), 받지 못하면
 * 다시 불러오기를 둡니다("failed").
 */
export default function PlaceTasterRecord({
  record,
  panelId,
  loadState,
  onRetry,
}: {
  record: PlaceRecord;
  panelId: string;
  loadState?: "loading" | "failed";
  onRetry: () => void;
}) {
  const { headline, detail } = splitReason(record.note.trim());
  const { tagLimits } = useAppData();
  const tagGroups = recordTagGroups(record, tagLimits);
  const recordedDate = formatDotDate(record.recordedAt);
  const recordedAgo = formatRelativeTime(record.recordedAt);
  return (
    <article className="r-place-record" aria-label={`${record.tasterName}의 기록`}>
      {headline && <p className="r-place-record__quote">&ldquo;{headline}&rdquo;</p>}
      {recordedDate && (
        <small className="r-place-record__when">
          {recordedAgo === recordedDate ? `${recordedDate} 기록` : `${recordedAgo} 기록 · ${recordedDate}`}
        </small>
      )}
      {detail && <p className="r-place-record__story">{detail}</p>}

      {loadState === "loading" && (
        <Skeleton
          shape="card"
          label="이 맛객의 취향 태그와 대표 메뉴를 불러오고 있어요…"
          className="r-place-record__part"
        />
      )}
      {loadState === "failed" && (
        <p className="r-info-note r-place-record__part">
          이 맛객의 취향 태그와 대표 메뉴를 불러오지 못했어요.{" "}
          <button type="button" className="r-text-button" onClick={onRetry}>
            다시 불러오기
          </button>
        </p>
      )}
      {tagGroups.length > 0 && (
        <section className="r-place-record__part" aria-labelledby={`${panelId}-style`}>
          <h2 className="r-place-section__title" id={`${panelId}-style`}>
            이런 스타일이에요
          </h2>
          <ul className="r-place-styles">
            {tagGroups.map((group) => (
              <li key={group.key}>
                <span className="r-place-styles__head">
                  <GroupIcon look={tagGroupLook(group.key)} />
                  <b>{group.label}</b>
                  <em>{group.tags.length}개</em>
                </span>
                <span className="r-place-styles__tags">
                  {group.tags.map((tag) => (
                    <HashTag key={tag} tag={tag} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
