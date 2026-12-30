import { useMemo, useState } from "react";
import { RETRY_LATER_MESSAGE } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceThumb from "../../components/PlaceThumb";
import { EmptyState, PageIntro, Segmented, Skeleton, TopBar } from "../../components/ui";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import type { MyPlaceQuery } from "../../services/places";
import { formatDayWithWeekday, WEEKDAYS } from "../../utils/format";
import { dayKey, diaryEntries, formatDiaryRoute, isSameMonth, parseDiaryRoute, type DiaryView } from "./diary";
import DiaryEntryCard from "./DiaryEntryCard";
import { useRecordDays } from "./useRecordDays";

/**
 * 기록 달력(#diary/<연-월>, 보드 14-01): 뒤로 버튼 옆 큰 "기록 달력"과 한 줄 설명, "달력 | 사진" 전환, 카드 안 "< 2025년 3월 >"와 날짜
 * (기록한 날은 그날 대표 사진을 넣은 원에 흰 날짜 — 사진이 없으면 연한 코랄 원 — 과 두 곳 이상이면 오른쪽 위 수, 고른 날은 코랄 테두리·코랄 원), 아래 "3월 21일 (금)의 기록 N곳" 띠(기록 하나가 맛집 한 곳이라 다른 목록처럼 "곳")와 기록 줄입니다. 처음에는 그 달 가장 최근 기록한 날을 고르고,
 * 고른 날을 다시 누르면 그 달 기록 전부를 보여 줍니다.
 * "사진"(#diary/photo)은 내 기록의 대표 사진을 최근 순으로 세 칸씩 모아 보여 주고(PhotoView), 누르면 그 맛집 상세로 갑니다.
 * 달력 칸 사진·수와 사진 모아 보기는 보드 14-01에 없지만 보드 적용 때 빠진 기능이라 되살렸습니다(2026-12-28, board-gaps.md).
 * 보던 달·보기 방식은 주소에 담아(이동 기록은 늘리지 않고 바꿈) 상세에 다녀와도 그대로 돌아옵니다.
 * 기록한 날은 그 달 날마다 수(useRecordDays)로, 아래 기록 줄은 고른 날·그 달의 내 기록 목록을 서버가 20곳씩 나눠 주는 대로 받습니다
 * (useMyPlaceList RECORD from·to, 2026-12-22 점검 7번 전에는 내 기록을 모두 받아 화면에서 나눔).
 */
export default function DiaryScreen({ routeId }: { routeId: string }) {
  const { year, month, view } = parseDiaryRoute(routeId);
  // undefined면 그 달의 가장 최근 기록한 날을 고른 것처럼 보여 줍니다(보드 14-01). null은 그 달 기록 전부입니다.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);

  function moveMonth(step: number) {
    setSelected(undefined);
    const next = new Date(year, month + step, 1);
    go("diary", formatDiaryRoute({ year: next.getFullYear(), month: next.getMonth(), view }), true);
  }
  function setView(next: DiaryView) {
    go("diary", formatDiaryRoute({ year, month, view: next }), true);
  }

  return (
    <main className="r-screen r-me-diary">
      {/* 다른 나 탭 화면(최근 본 곳·기록할 곳 등)과 같은 머리: 뒤로 버튼만 있는 막대 + 큰 제목·설명(2026-12-04) */}
      <TopBar title="기록 달력" fallback="my" variant="plain" />
      <div className="r-me-body">
        <PageIntro title="기록 달력" message="날짜별로 남긴 기록을 찾아보세요." icon="book" />
        {/* 기록이 하나도 없어도 달력은 늘 그리고(기록한 날 표시만 없음), 아래 목록 자리에만 첫 기록 안내를 둡니다. */}
        <Segmented<DiaryView>
          label="기록 보기 방식"
          value={view}
          onChange={setView}
          options={[
            { value: "calendar", label: "달력" },
            { value: "photo", label: "사진" },
          ]}
        />
        {view === "photo" ? (
          <PhotoView />
        ) : (
          <CalendarView
            // 달이 바뀌면 새로 그립니다(받은 날·목록이 그 달 것만 남게).
            key={formatDiaryRoute({ year, month, view })}
            year={year}
            month={month}
            selected={selected}
            onMonth={moveMonth}
            onSelect={setSelected}
          />
        )}
      </div>
    </main>
  );
}

/** 사진 모아 보기의 조건: 내 기록 전부(최근 기록한 순, 서버가 20곳씩) */
const PHOTO_QUERY: MyPlaceQuery = { kind: "RECORD" };

/**
 * 사진 모아 보기: 내 기록의 대표 사진(내 기록 사진 → 없으면 가게 사진 → 없으면 "사진 없음" 칸)을 최근 순으로 세 칸씩 놓고, 사진 아래쪽에
 * 가게 이름(길면 …)을 얹습니다. 누르면 그 맛집 상세로 가고, 끝에 닿으면 다음 묶음을 받습니다.
 */
function PhotoView() {
  const list = useMyPlaceList(PHOTO_QUERY);
  const entries = useMemo(() => diaryEntries(list.items.map((item) => item.place)), [list.items]);
  if (!entries.length && list.status === "loading")
    return <Skeleton shape="card" count={2} label="사진을 불러오고 있어요…" />;
  if (!entries.length && list.status === "failed")
    return (
      <EmptyState
        tone="error"
        title="사진을 불러오지 못했어요"
        message={RETRY_LATER_MESSAGE}
        action={{ label: "다시 불러오기", onClick: list.retry }}
      />
    );
  if (!entries.length)
    return (
      <EmptyState
        icon="book"
        title="아직 기록이 없어요"
        message="다녀온 맛집을 기록하면 사진이 이곳에 모여요."
        action={{ label: "기록 남기기", onClick: () => go("register") }}
      />
    );
  return (
    <>
      <ul className="r-me-photos">
        {entries.map((entry) => (
          <li key={entry.place.id}>
            <button type="button" onClick={() => go("place", entry.place.id)}>
              <PlaceThumb place={entry.place} photo={entry.photo} fallback="icon" className="r-me-photos__thumb" />
              <b>{entry.place.name}</b>
            </button>
          </li>
        ))}
      </ul>
      <ListMore
        hasMore={list.hasMore}
        onMore={list.loadMore}
        itemCount={entries.length}
        isLoading={list.isLoadingMore}
        isFailed={list.isMoreFailed}
      />
    </>
  );
}

function CalendarView({
  year,
  month,
  selected,
  onMonth,
  onSelect,
}: {
  year: number;
  month: number;
  selected: string | null | undefined;
  onMonth: (step: number) => void;
  /** 고른 날(같은 날을 다시 누르면 null: 그 달 전부) */
  onSelect: (key: string | null) => void;
}) {
  const today = new Date();
  const todayKey = dayKey(today);
  const isCurrentMonth = isSameMonth(today, year, month);
  const leading = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const record = useRecordDays(new Date(year, month, 1), new Date(year, month + 1, 1));
  // 그 달 가장 최근 기록한 날(서버는 오래된 날부터 주므로 마지막)입니다.
  const latestKey = [...record.days.keys()].pop() ?? null;
  const active = selected === undefined ? latestKey : selected;
  const selectedDate = active ? dateOfKey(active) : null;
  // 처음 고를 날은 기록한 날을 받은 뒤 정하므로 그때까지 목록을 묻지 않습니다(그 달 전부를 받았다가 다시 받지 않게).
  const isWaitingDays = selected === undefined && record.status === "loading";
  const query = useMemo<MyPlaceQuery | null>(() => {
    if (isWaitingDays) return null;
    const from = selectedDate ?? new Date(year, month, 1);
    const to = selectedDate
      ? new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate() + 1)
      : new Date(year, month + 1, 1);
    return { kind: "RECORD", from: from.toISOString(), to: to.toISOString() };
  }, [isWaitingDays, selectedDate?.getTime(), year, month]);
  const list = useMyPlaceList(query);
  const shown = useMemo(() => diaryEntries(list.items.map((item) => item.place)), [list.items]);
  const shownCount = list.first?.totalCount ?? shown.length;
  // 기록이 하나도 없는지는 첫 묶음의 그 목록 전체 수(기간과 상관없음)로 봅니다.
  const hasNoRecords = list.first?.allCount === 0;
  const isListLoading = isWaitingDays || list.status === "loading";

  return (
    <>
      <div className="r-me-calendar">
        <div className="r-me-month">
          <button type="button" className="r-icon-button" onClick={() => onMonth(-1)} aria-label="지난달">
            <Icon name="back" />
          </button>
          <b aria-live="polite">
            {year}년 {month + 1}월
          </b>
          <button
            type="button"
            className="r-icon-button"
            onClick={() => onMonth(1)}
            aria-label="다음 달"
            disabled={isCurrentMonth}
          >
            <Icon name="chevron" />
          </button>
        </div>
        <div className="r-me-calendar__weekdays" aria-hidden="true">
          {WEEKDAYS.map((name, index) => (
            <span key={name} className={index === 0 ? "is-sunday" : ""}>
              {name}
            </span>
          ))}
        </div>
        <div className="r-me-calendar__grid">
          {Array.from({ length: leading }, (_, index) => (
            <span key={`blank-${index}`} />
          ))}
          {Array.from({ length: days }, (_, index) => {
            const date = new Date(year, month, index + 1);
            const key = dayKey(date);
            const dayCount = record.days.get(key);
            const dayPhoto = record.photos.get(key);
            const state = `${date.getDay() === 0 ? " is-sunday" : ""}${key === todayKey ? " is-today" : ""}${
              key === active ? " is-selected" : ""
            }`;
            if (!dayCount)
              return (
                <span key={key} className={`r-me-day${state}`}>
                  {index + 1}
                </span>
              );
            return (
              <button
                type="button"
                key={key}
                className={`r-me-day is-recorded${dayPhoto ? " has-photo" : ""}${state}`}
                aria-pressed={key === active}
                aria-label={`${formatDayWithWeekday(date)} 기록 ${dayCount}곳`}
                onClick={() => onSelect(key === active ? null : key)}
              >
                {dayPhoto && <img src={dayPhoto} alt="" loading="lazy" decoding="async" />}
                <span>{index + 1}</span>
                {dayCount > 1 && <i aria-hidden="true">{dayCount}</i>}
              </button>
            );
          })}
        </div>
      </div>

      <section className="r-me-section">
        <p className="r-date-band">
          {selectedDate
            ? `${formatDayWithWeekday(selectedDate)}의 기록 ${shownCount}곳`
            : `${month + 1}월 기록 ${shownCount}곳`}
        </p>
        {isListLoading && !shown.length ? (
          <Skeleton shape="card" count={2} label="기록을 불러오고 있어요…" />
        ) : list.status === "failed" && !shown.length ? (
          <EmptyState
            tone="error"
            title="기록을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: list.retry }}
          />
        ) : shown.length ? (
          <>
            {shown.map((entry) => (
              <DiaryEntryCard key={entry.place.id} entry={entry} />
            ))}
            <ListMore
              hasMore={list.hasMore}
              onMore={list.loadMore}
              itemCount={shown.length}
              isLoading={list.isLoadingMore}
              isFailed={list.isMoreFailed}
            />
          </>
        ) : hasNoRecords ? (
          <EmptyState
            icon="book"
            title="아직 기록이 없어요"
            message="다녀온 맛집을 기록하면 이곳 달력에 쌓여요."
            action={{ label: "기록 남기기", onClick: () => go("register") }}
          />
        ) : (
          <EmptyState icon="book" title="이 달에는 남긴 기록이 없어요" />
        )}
      </section>
    </>
  );
}

/** 날짜 키(diary.dayKey, "2026-3-7")를 그날 0시로 바꿉니다. */
function dateOfKey(key: string): Date {
  const [year, month, date] = key.split("-").map(Number);
  return new Date(year, month - 1, date);
}
