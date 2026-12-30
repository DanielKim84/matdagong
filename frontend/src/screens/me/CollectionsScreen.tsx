import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go, useRoute } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import PlaceThumb from "../../components/PlaceThumb";
import SelectChip from "../../components/SelectChip";
import SubscribedPhotoBadge from "../../components/SubscribedPhotoBadge";
import SwipeRow from "../../components/SwipeRow";
import VisibilityPill from "../../components/VisibilityPill";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import type { MyPlaceItem, MyPlacePage, MyPlaceQuery } from "../../services/places";
import { placePhoto, placeRowMeta, type PlaceSummary, type RecordVisibility } from "../../models/place";
import { MY_PLACE_CATEGORY_ICONS, MY_PLACE_CATEGORY_LABELS, MY_PLACES_LOAD_FAILED_TITLE } from "../../models/myPlace";
import { placeQuote } from "../../models/recordReason";
import { countByPeriodGroups, groupByPeriod } from "../../utils/dateGroups";
import { formatDotDate } from "../../utils/format";
import DeleteRecordSheet from "../place/DeleteRecordSheet";
import { useRecordVisibilityChange } from "./useRecordVisibilityChange";

/**
 * 내 맛집 모음의 두 갈래입니다(#saved/wish|record). 다녀온 곳(기록 없이 다녀온 곳)은 나 탭의 기록할 곳(#drafts, QuickDraftsScreen)이,
 * 별로였던 곳은 별로였던 곳 화면이 따로 보여 줘, 한 장소는 한 목록에만 나옵니다.
 */
type Filter = "wish" | "record";

/** 모음 맨 위 큰 제목 아래 설명입니다(보드 13-02 가볼 곳 · 13-04 내 기록). */
const COLLECTION_INTRO: Record<Filter, ReactNode> = {
  wish: (
    <>
      가고 싶은 맛집을 저장한 모음이에요.
      <br />
      방문 여부와 관계없이 따로 보관해요.
    </>
  ),
  record: <>내가 기록을 남긴 맛집이에요. 공개 범위 칩을 누르면 기록 수정도 할 수 있어요.</>,
};

/** 고른 갈래에 맞는 곳이 없을 때의 안내입니다. 아이콘은 갈래 아이콘(MY_PLACE_CATEGORY_ICONS)입니다. */
const EMPTY_COPY: Record<Filter, { title: string; message: string }> = {
  wish: { title: "아직 가볼 곳이 없어요", message: "마음에 드는 맛집의 하트를 누르면 이곳에 모여요." },
  record: {
    title: "아직 남긴 기록이 없어요",
    message: "다녀온 곳을 기록하면 이곳에 모이고 공개 범위를 관리할 수 있어요.",
  },
};

const VISIBILITY_OPTIONS: { value: RecordVisibility; label: string }[] = [
  { value: "PUBLIC", label: "공개" },
  { value: "PRIVATE", label: "나만 보기" },
];

/** 주소의 두 번째 칸(#saved/record)에서 갈래를 읽습니다. 모르는 값은 가볼 곳입니다. */
function filterOf(id: string): Filter {
  return id === "record" ? "record" : "wish";
}

/** 고른 갈래·칩의 서버 목록 조건입니다(분류 칩 "cuisine:한식", 공개 범위 칩 PUBLIC · PRIVATE). */
function queryOf(filter: Filter, chip: string): MyPlaceQuery {
  if (filter === "record") return { kind: "RECORD", visibility: chip === "all" ? null : (chip as RecordVisibility) };
  return { kind: "WISH", cuisine: chip.startsWith("cuisine:") ? chip.slice("cuisine:".length) : null };
}

/**
 * 내 맛집 모음(#saved/갈래, 보드 13-02·13-04): 위 바에 갈래 이름, 큰 제목 "가볼 곳 N곳"과 설명, 칩, 기간 띠("오늘 · 11월 27일 (금)",
 * "최근 7일", "그 전" — 기록할 곳·별로였던 곳과 같은 groupByPeriod), 가게 줄입니다.
 * - 가볼 곳: 하트한 날로 나눔. 분류 칩(전체 · 한식 · …), 줄은 사진 · 이름 · "분류 · 거리 · 동네" · 한마디 · 오른쪽 코랄 하트(누르면 하트 풀기 시트).
 * - 내 기록: 기록한 날로 나눔. 전체 · 공개 · 나만 보기 칩, 줄마다 기록 날짜 · 한마디 · 공개 범위 고르기(공개 파랑 / 나만 보기 회색,
 *   바꾸기 전에 확인 useRecordVisibilityChange, 다시 받기 전까지 바꾼 값으로 먼저 보임, 목록 맨 아래 "기록 수정").
 *   이미 남긴 기록을 보는 화면이라 아래 "기록 남기기" 버튼은 두지 않습니다(2026-12-04 사용자 결정, 보드 13-04와 다름).
 *   기록이 하나도 없을 때만 빈 화면에 "기록 남기기"를 둡니다.
 *   줄을 왼쪽으로 밀거나 꾹 누르면 "지우기"(SwipeRow, 기록할 곳·알림과 같음)가 나오고, 누르면 맛집 상세와 같은 삭제 확인 시트
 *   (DeleteRecordSheet, 보드 18-03)를 엽니다.
 *   칩 아래 "여러 곳 고르기"를 누르면 고르기 상태가 됩니다: 줄을 누르면 체크(상세로 가지 않음), 위에 "전체 선택 · N곳 선택"과 "취소",
 *   아래 고정 줄 "나만 보기로 · 공개로"로 고른 기록의 공개 범위를 한 번에 바꿉니다(확인 뒤 한 요청, useRecordVisibilityChange applyMany).
 *   보드 13-04에는 없지만 보드 적용 때 빠진 기능이라 되살렸습니다(2026-12-28, board-gaps.md). 전체 선택은 지금 받아 둔 줄을 모두 고릅니다.
 * 칩으로 거르면 칩 아래에 날짜 띠와 같은 연한 코랄 띠로 "조건에 맞는 곳 N곳"을 보여 줍니다(제목의 N곳은 그 갈래 전체 수).
 * 거리는 위치 권한이 이미 있을 때만 보입니다(useGrantedPosition).
 * 목록·칩·수는 서버가 거르고 줄 세워 20곳씩 나눠 줍니다(MyPlaceService.list, useMyPlaceList, 2026-12-22 점검 7번). 띠의 "N곳"은 서버가 센
 * 날마다 수로 기간 전체 수를 보여 줍니다(countByPeriodGroups).
 */
export default function CollectionsScreen() {
  const app = useAppData();
  const route = useRoute();
  const filter = filterOf(route.id);
  const [chip, setChip] = useState<string>("all");
  // 같은 화면에서 갈래만 바뀌면(나 탭 숫자 칸 → 다른 갈래) 칩을 처음 값으로 되돌립니다.
  useEffect(() => setChip("all"), [filter]);
  const { changed, isSaving, applyChange, applyMany } = useRecordVisibilityChange();
  // 여러 곳 고르기: null이면 고르기 상태가 아니고, 배열이면 고른 장소 ID입니다. 갈래·칩이 바뀌면 고르기를 끝냅니다.
  const [picked, setPicked] = useState<string[] | null>(null);
  useEffect(() => setPicked(null), [filter, chip]);
  const isPicking = filter === "record" && picked !== null;
  const position = useGrantedPosition();
  // 내 기록 줄: 지우기가 드러난 줄(한 번에 하나)과 삭제 확인 시트를 연 가게입니다.
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PlaceSummary | null>(null);
  // 지우는 중인 내 기록(장소 ID)입니다. 그동안 그 줄의 지우기 버튼을 막습니다.
  const [removingIds, setRemovingIds] = useState<string[]>([]);

  const myRecordOf = (place: PlaceSummary) => place.mine;
  // 방금 공개 범위를 바꾼 기록은 그 줄을 다시 받기 전까지 바꾼 값으로 먼저 보여 줍니다.
  const isPlacePublic = (place: PlaceSummary) =>
    place.id in changed ? changed[place.id] : myRecordOf(place)?.visibility !== "PRIVATE";
  const isPublic = (entry: MyPlaceItem) => isPlacePublic(entry.place);
  const query = useMemo(() => queryOf(filter, chip), [filter, chip]);
  const list = useMyPlaceList(query);
  const shown = list.items;
  // 칩을 바꿔 다시 받는 동안에도 칩·제목 수가 비었다 차지 않게 앞 조건의 첫 묶음 값을 둡니다(갈래가 같을 때만).
  const lastMeta = useRef<{ filter: Filter; meta: MyPlacePage } | null>(null);
  if (list.first) lastMeta.current = { filter, meta: list.first };
  const meta = list.first ?? (lastMeta.current?.filter === filter ? lastMeta.current.meta : null);
  const allCount = meta?.allCount ?? 0;
  const chips: { value: string; label: string }[] =
    filter === "record"
      ? [
          { value: "all", label: `전체 (${allCount})` },
          { value: "PUBLIC", label: `공개 (${meta?.publicCount ?? 0})` },
          { value: "PRIVATE", label: `나만 보기 (${meta?.privateCount ?? 0})` },
        ]
      : [
          { value: "all", label: "전체" },
          ...(meta?.cuisines ?? []).map((name) => ({ value: `cuisine:${name}`, label: name })),
        ];
  // 가볼 곳은 하트한 날, 내 기록은 기록한 날로 나눕니다(서버가 그 시각 최신순으로 보냄, MyPlaceItem.at).
  const timeOf = (entry: MyPlaceItem) => entry.at;
  const bands = groupByPeriod(shown, timeOf);
  // 띠의 "N곳"은 받은 만큼이 아니라 그 기간 전체 수입니다(서버가 센 날마다 수, 기록할 곳과 같은 countByPeriodGroups).
  const bandCounts = list.first ? countByPeriodGroups(list.first.dayCounts, list.first.totalCount) : null;
  const title = MY_PLACE_CATEGORY_LABELS[filter];
  const isLoadingFirst = !shown.length && list.status === "loading";
  const isLoadFailed = !shown.length && list.status === "failed";

  // 고른 것 가운데 지금 목록에 보이는 줄만 셉니다(다시 받아 사라진 줄은 빼고).
  const pickedShown = isPicking ? picked.filter((id) => shown.some((entry) => entry.place.id === id)) : [];
  const isAllPicked = shown.length > 0 && pickedShown.length === shown.length;
  function togglePick(placeId: string) {
    setPicked((current) =>
      current === null
        ? current
        : current.includes(placeId)
          ? current.filter((id) => id !== placeId)
          : [...current, placeId],
    );
  }
  async function changePicked(shouldMakePublic: boolean) {
    if (await applyMany(pickedShown, shouldMakePublic)) setPicked(null);
  }

  /** 내 기록을 지웁니다. 응답 전에 같은 줄을 또 지우지 않게 지우는 중인 장소는 건너뜁니다. */
  function removeRecord(place: PlaceSummary) {
    if (removingIds.includes(place.id)) return;
    setRemovingIds((ids) => [...ids, place.id]);
    void app.actions.deleteOwnRecord(place).finally(() => setRemovingIds((ids) => ids.filter((id) => id !== place.id)));
  }

  return (
    <main className="r-screen r-me-collections">
      <TopBar title={title} fallback="my" variant="plain" />
      <div className="r-me-body">
        <PageIntro
          // 수는 받은 뒤에만 붙입니다(받는 중·못 받았을 때 "0곳"으로 보이지 않게).
          title={meta ? `${title} ${allCount}곳` : title}
          message={COLLECTION_INTRO[filter]}
          icon={MY_PLACE_CATEGORY_ICONS[filter]}
        />
        {/* 칩은 목록이 비어도 늘 둡니다(내 기록은 "전체 (0)"처럼 수까지). */}
        <div className="r-chips r-chips--list" role="group" aria-label={`${title} 거르기`}>
          {chips.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`r-chip ${chip === option.value ? "is-on" : ""}`}
              aria-pressed={chip === option.value}
              onClick={() => setChip(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {/* 내 기록: 여러 곳의 공개 범위를 한 번에 바꾸는 고르기 줄(고르는 중에는 전체 선택 · 취소) */}
        {filter === "record" && shown.length > 0 && (
          <div className="r-me-pick-bar">
            {isPicking ? (
              <>
                <button
                  type="button"
                  className="r-me-pick-bar__all"
                  aria-pressed={isAllPicked}
                  onClick={() => setPicked(isAllPicked ? [] : shown.map((entry) => entry.place.id))}
                >
                  <span className={`r-me-pick-check ${isAllPicked ? "is-on" : ""}`} aria-hidden="true">
                    <Icon name="check" />
                  </span>
                  전체 선택
                  <small>{pickedShown.length}곳 선택</small>
                </button>
                <button type="button" className="r-me-pick-bar__button" onClick={() => setPicked(null)}>
                  취소
                </button>
              </>
            ) : (
              <>
                <span>여러 곳의 공개 범위를 한 번에 바꿀 수 있어요.</span>
                <button type="button" className="r-me-pick-bar__button" onClick={() => setPicked([])}>
                  여러 곳 고르기
                </button>
              </>
            )}
          </div>
        )}
        {/* 내 기록 칩은 칩 글자에 수가 있어 따로 두지 않습니다. */}
        {filter === "wish" && chip !== "all" && (
          <p className="r-date-band">
            조건에 맞는 곳 <small>{list.first?.totalCount ?? shown.length}곳</small>
          </p>
        )}

        {isLoadingFirst ? (
          <Skeleton shape="row" count={4} label="내 장소를 불러오고 있어요…" />
        ) : isLoadFailed ? (
          <EmptyState
            tone="error"
            title={MY_PLACES_LOAD_FAILED_TITLE}
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: list.retry }}
          />
        ) : shown.length ? (
          bands.map((band) => (
            <section className="r-me-recent-group" key={band.key} aria-label={band.label}>
              <p className="r-date-band">
                {band.label} <small>{bandCounts?.[band.key as keyof typeof bandCounts] ?? band.items.length}곳</small>
              </p>
              {/* 줄마다 흰 카드(보드 13-02 가볼 곳 모양, 내 기록도 같은 카드, 2026-12-02) */}
              <ul className="r-collection-rows r-collection-rows--cards">
                {band.items.map((entry) => {
                  const { place } = entry;
                  const photo = placePhoto(place);
                  const meta = placeRowMeta(place, position);
                  const recordedDate = formatDotDate(myRecordOf(place)?.recordedAt);
                  const quote = placeQuote(place);
                  const rowBody = (
                    <>
                      <button type="button" className="r-collection-row__main" onClick={() => go("place", place.id)}>
                        <span className="r-collection-row__photo">
                          <PlaceThumb
                            place={place}
                            photo={photo}
                            fallback="icon"
                            badge={filter === "wish" ? <SubscribedPhotoBadge place={place} /> : undefined}
                          />
                        </span>
                        <span className="r-collection-row__copy">
                          <b>{place.name}</b>
                          {meta && <small className="r-list-meta">{meta}</small>}
                          {quote && <q>{quote}</q>}
                          {/* 가볼 곳은 4줄에 이 가게를 기록한 맛객(발견·최근 본 곳과 같음) */}
                          {filter === "wish" && <PlaceTastersLine place={place} />}
                          {/* 내 기록은 4줄 상태 줄에 기록한 날짜(오른쪽 아래 공개 범위 칩과 한 줄) */}
                          {filter === "record" && recordedDate && (
                            <small className="r-collection-row__date">{recordedDate}</small>
                          )}
                        </span>
                      </button>
                      {filter === "wish" ? (
                        <button
                          type="button"
                          className="r-collection-row__heart"
                          aria-label={`${place.name} 하트 풀기`}
                          onClick={() => void app.actions.chooseLike(place.id)}
                        >
                          <Icon name="heart" filled />
                        </button>
                      ) : (
                        // 공개 범위 목록 맨 아래 "기록 수정": 맛집 상세에 들어가지 않고 바로 기록 수정 화면(#register/장소)으로 갑니다.
                        // 수정 버튼을 따로 두면 줄 오른쪽이 두 칸으로 쌓여 어수선해서 목록 안에 넣었습니다(2026-11-30).
                        <SelectChip
                          label={`${place.name} 공개 범위`}
                          className={`r-collection-row__visibility ${isPublic(entry) ? "is-public" : "is-private"}`}
                          value={isPublic(entry) ? "PUBLIC" : "PRIVATE"}
                          icon={isPublic(entry) ? "globe" : "lock"}
                          options={VISIBILITY_OPTIONS}
                          onChange={(next) => void applyChange(place.id, next === "PUBLIC")}
                          action={{ label: "기록 수정", icon: "pencil", onPick: () => go("register", place.id) }}
                        />
                      )}
                    </>
                  );
                  // 고르는 중: 줄 전체가 고르기 버튼(상세로 가지 않음), 왼쪽 위 체크, 공개 범위는 바꿀 수 없는 알약으로만 보입니다.
                  if (isPicking) {
                    const isOn = pickedShown.includes(place.id);
                    return (
                      <li key={place.id} className={`r-collection-row is-picking ${isOn ? "is-picked" : ""}`}>
                        <button
                          type="button"
                          className="r-collection-row__main"
                          aria-pressed={isOn}
                          onClick={() => togglePick(place.id)}
                        >
                          <span className="r-collection-row__photo">
                            <PlaceThumb place={place} photo={photo} fallback="icon" />
                          </span>
                          <span className="r-collection-row__copy">
                            <b>{place.name}</b>
                            {meta && <small className="r-list-meta">{meta}</small>}
                            {quote && <q>{quote}</q>}
                            {recordedDate && <small className="r-collection-row__date">{recordedDate}</small>}
                          </span>
                          <span className={`r-me-pick-check ${isOn ? "is-on" : ""}`} aria-hidden="true">
                            <Icon name="check" />
                          </span>
                          <span className="r-collection-row__visibility">
                            <VisibilityPill isPublic={isPublic(entry)} />
                          </span>
                        </button>
                      </li>
                    );
                  }
                  if (filter !== "record") {
                    return (
                      <li key={place.id} className="r-collection-row">
                        {rowBody}
                      </li>
                    );
                  }
                  return (
                    <SwipeRow
                      key={place.id}
                      isOpen={swipedId === place.id}
                      onOpenChange={(isOpen) => setSwipedId(isOpen ? place.id : null)}
                      mainClassName="r-collection-row"
                      action={{
                        label: "지우기",
                        icon: "trash",
                        ariaLabel: `${place.name} 내 기록 지우기`,
                        onClick: () => {
                          setSwipedId(null);
                          setDeleting(place);
                        },
                        isDisabled: removingIds.includes(place.id),
                      }}
                    >
                      {rowBody}
                    </SwipeRow>
                  );
                })}
              </ul>
            </section>
          ))
        ) : (
          <EmptyState
            icon={MY_PLACE_CATEGORY_ICONS[filter]}
            title={allCount ? "이 조건에 맞는 곳이 없어요" : EMPTY_COPY[filter].title}
            message={allCount ? "다른 칩을 골라 보세요." : EMPTY_COPY[filter].message}
            action={
              allCount
                ? undefined
                : filter === "wish"
                  ? { label: "내 지도에서 찾기", onClick: () => go("mymap") }
                  : { label: "기록 남기기", onClick: () => go("register") }
            }
          />
        )}
        {filter === "record" && shown.length > 0 && !isPicking && (
          <p className="r-swipe-hint">줄을 왼쪽으로 밀거나 꾹 누르면 지울 수 있어요.</p>
        )}
        <ListMore
          hasMore={list.hasMore}
          onMore={list.loadMore}
          itemCount={shown.length}
          isLoading={list.isLoadingMore}
          isFailed={list.isMoreFailed}
        />
      </div>

      {isPicking && (
        <div className="r-action-bar r-me-pick-actions">
          <button
            type="button"
            className="r-button r-button--secondary"
            disabled={!pickedShown.length || isSaving}
            onClick={() => void changePicked(false)}
          >
            나만 보기로
          </button>
          <button
            type="button"
            className="r-button r-button--primary"
            disabled={!pickedShown.length || isSaving}
            onClick={() => void changePicked(true)}
          >
            공개로
          </button>
        </div>
      )}

      {deleting && (
        <DeleteRecordSheet
          isPrivate={!isPlacePublic(deleting)}
          onMakePrivate={() => {
            void applyChange(deleting.id, false, { askFirst: false });
            setDeleting(null);
          }}
          onDelete={() => {
            removeRecord(deleting);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </main>
  );
}
