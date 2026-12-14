import { useEffect, useState, type ReactNode } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go, useRoute } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import PlaceThumb from "../../components/PlaceThumb";
import SelectChip from "../../components/SelectChip";
import SwipeRow from "../../components/SwipeRow";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { useListPage } from "../../hooks/useListPage";
import { isMyTaster, placePhoto, type Place } from "../../models/place";
import { countByGroup, groupByPeriod } from "../../utils/dateGroups";
import { formatDotDate, mainCategory } from "../../utils/format";
import { MY_PLACE_CATEGORY_ICONS, MY_PLACE_CATEGORY_LABELS } from "../mymap/myMapModel";
import { useMyPlaceEntries } from "./myPlaceCollection";
import DeleteRecordSheet from "../place/DeleteRecordSheet";
import { placeQuote, placeRowMeta } from "./placeQuote";
import { useRecordVisibilityChange } from "./useRecordVisibilityChange";

/**
 * 내 맛집 모음의 두 갈래입니다(#saved/wish|record). 다녀온 곳(기록 없이 다녀온 곳)은 나 탭의 기록할 곳(#drafts, QuickDraftsScreen)이,
 * 별로였던 곳은 별로였던 곳 화면이 따로 보여 줘, 한 장소는 한 목록에만 나옵니다.
 */
type Filter = "wish" | "record";
type Entry = ReturnType<typeof useMyPlaceEntries>[number];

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

/** 내 기록 화면의 칩: 전체 · 공개 · 나만 보기(보드 13-04). 처음은 전체입니다. */
type RecordFilter = "all" | "public" | "private";

const VISIBILITY_OPTIONS: { value: "public" | "private"; label: string }[] = [
  { value: "public", label: "공개" },
  { value: "private", label: "나만 보기" },
];

/** 주소의 두 번째 칸(#saved/record)에서 갈래를 읽습니다. 모르는 값은 가볼 곳입니다. */
function filterOf(id: string): Filter {
  return id === "record" ? "record" : "wish";
}

/** 가게 분류의 큰 이름(한식·카페 등)입니다. 분류 칩에 씁니다. */
function cuisineOf(place: Place): string {
  return mainCategory(place.category);
}

/**
 * 내 맛집 모음(#saved/갈래, 보드 13-02·13-04): 위 바에 갈래 이름, 큰 제목 "가볼 곳 N곳"과 설명, 칩, 기간 띠("오늘 · 11월 27일 (금)",
 * "최근 7일", "그 전" — 기록할 곳·별로였던 곳과 같은 groupByPeriod), 가게 줄입니다.
 * - 가볼 곳: 하트한 날로 나눔. 분류 칩(전체 · 한식 · …), 줄은 사진 · 이름 · "분류 · 거리 · 동네" · 한마디 · 오른쪽 코랄 하트(누르면 하트 풀기 시트).
 * - 내 기록: 기록한 날로 나눔. 전체 · 공개 · 나만 보기 칩, 줄마다 기록 날짜 · 한마디 · 공개 범위 고르기(공개 파랑 / 나만 보기 회색,
 *   바꾸기 전에 확인 useRecordVisibilityChange, 다시 받기 전까지 바꾼 값으로 먼저 보임, 목록 맨 아래 "기록 수정").
 *   이미 남긴 기록을 보는 화면이라 아래 "내 기록 남기기" 버튼은 두지 않습니다(2026-12-04 사용자 결정, 보드 13-04와 다름).
 *   기록이 하나도 없을 때만 빈 화면에 "기록 남기기"를 둡니다.
 *   줄을 왼쪽으로 밀거나 꾹 누르면 "지우기"(SwipeRow, 기록할 곳·알림과 같음)가 나오고, 누르면 맛집 상세와 같은 삭제 확인 시트
 *   (DeleteRecordSheet, 보드 18-03)를 엽니다.
 * 칩으로 거르면 칩 아래에 날짜 띠와 같은 연한 코랄 띠로 "조건에 맞는 곳 N곳"을 보여 줍니다(제목의 N곳은 그 갈래 전체 수).
 * 거리는 위치 권한이 이미 있을 때만 보입니다(useGrantedPosition).
 */
export default function CollectionsScreen() {
  const app = useAppData();
  const route = useRoute();
  const filter = filterOf(route.id);
  const [chip, setChip] = useState<string>("all");
  // 같은 화면에서 갈래만 바뀌면(나 탭 숫자 칸 → 다른 갈래) 칩을 처음 값으로 되돌립니다.
  useEffect(() => setChip("all"), [filter]);
  const { changed, applyChange } = useRecordVisibilityChange();
  const position = useGrantedPosition();
  // 내 기록 줄: 지우기가 드러난 줄(한 번에 하나)과 삭제 확인 시트를 연 가게입니다.
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Place | null>(null);
  // 지우는 중인 내 기록(장소 ID)입니다. 그동안 그 줄의 지우기 버튼을 막습니다.
  const [removingIds, setRemovingIds] = useState<string[]>([]);

  const myRecordOf = (place: Place) => place.tasters.find(isMyTaster);
  // 방금 공개 범위를 바꾼 기록은 다시 받기 전까지 바꾼 값으로 먼저 보여 줍니다.
  const isPlacePublic = (place: Place) =>
    place.id in changed ? changed[place.id] : myRecordOf(place)?.visibility !== "PRIVATE";
  const isPublic = (entry: Entry) => isPlacePublic(entry.place);
  const base = useMyPlaceEntries().filter((entry) => entry.group === filter);
  const cuisines = [...new Set(base.map((entry) => cuisineOf(entry.place)).filter(Boolean))];
  const chips: { value: string; label: string }[] =
    filter === "record"
      ? [
          { value: "all", label: `전체 (${base.length})` },
          { value: "public", label: `공개 (${base.filter(isPublic).length})` },
          { value: "private", label: `나만 보기 (${base.filter((entry) => !isPublic(entry)).length})` },
        ]
      : [{ value: "all", label: "전체" }, ...cuisines.map((name) => ({ value: `cuisine:${name}`, label: name }))];
  const shown = base.filter((entry) => {
    if (chip === "all") return true;
    if (chip === ("public" satisfies RecordFilter)) return isPublic(entry);
    if (chip === ("private" satisfies RecordFilter)) return !isPublic(entry);
    return `cuisine:${cuisineOf(entry.place)}` === chip;
  });
  // 가볼 곳은 하트한 날, 내 기록은 기록한 날로 나눕니다(최신순).
  const timeOf = (entry: Entry) =>
    filter === "record" ? myRecordOf(entry.place)?.recordedAt : app.markedAt.liked[entry.place.id];
  const sorted = [...shown].sort((left, right) => (timeOf(right) ?? "").localeCompare(timeOf(left) ?? ""));
  const page = useListPage(sorted, `${filter}|${chip}`);
  const bands = groupByPeriod(page.shown, timeOf);
  // 띠의 "N곳"은 20개씩 보여 준 만큼이 아니라 그 기간 전체 수입니다(기록할 곳과 같은 countByGroup).
  const bandCounts = countByGroup(groupByPeriod(sorted, timeOf));
  const title = MY_PLACE_CATEGORY_LABELS[filter];
  // 내 기록·하트는 내 맛집 상태(myPlacesStatus)로 받고, 가볼 곳의 가게 정보는 공개 장소 목록에서 찾으므로 그 목록도 기다립니다.
  const isWaitingPlaces = filter === "wish" && app.likedPlaceIds.length > 0 && app.isLoading;
  const isLoadingFirst = !base.length && (app.myPlacesStatus === "loading" || isWaitingPlaces);
  const isLoadFailed = !base.length && app.myPlacesStatus === "failed";

  /** 내 기록을 지웁니다. 응답 전에 같은 줄을 또 지우지 않게 지우는 중인 장소는 건너뜁니다. */
  function removeRecord(place: Place) {
    if (removingIds.includes(place.id)) return;
    setRemovingIds((ids) => [...ids, place.id]);
    void app.actions.deleteOwnRecord(place).finally(() => setRemovingIds((ids) => ids.filter((id) => id !== place.id)));
  }

  return (
    <main className="r-screen r-me-collections">
      <TopBar title={title} fallback="my" variant="plain" />
      <div className="r-me-body">
        <PageIntro
          title={`${title} ${base.length}곳`}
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
        {/* 내 기록 칩은 칩 글자에 수가 있어 따로 두지 않습니다. */}
        {filter === "wish" && chip !== "all" && (
          <p className="r-date-band">
            조건에 맞는 곳 <small>{shown.length}곳</small>
          </p>
        )}

        {isLoadingFirst ? (
          <Skeleton shape="row" count={4} label="내 맛집을 불러오는 중…" />
        ) : isLoadFailed ? (
          <EmptyState
            tone="error"
            title="내 맛집을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: app.actions.reloadMyPlaces }}
          />
        ) : shown.length ? (
          bands.map((band) => (
            <section className="r-me-recent-group" key={band.key} aria-label={band.label}>
              <p className="r-date-band">
                {band.label} <small>{bandCounts[band.key]}곳</small>
              </p>
              {/* 줄마다 흰 카드(보드 13-02 가볼 곳 모양, 내 기록도 같은 카드로 시험 적용 2026-12-02) */}
              <ul className="r-collection-rows r-collection-rows--cards">
                {band.items.map((entry) => {
                  const { place } = entry;
                  const photo = placePhoto(place, myRecordOf(place), app.photoFor(place.id));
                  const meta = placeRowMeta(place, position);
                  const recordedDate = formatDotDate(myRecordOf(place)?.recordedAt);
                  const quote = placeQuote(place);
                  const rowBody = (
                    <>
                      <button type="button" className="r-collection-row__main" onClick={() => go("place", place.id)}>
                        <span className="r-collection-row__photo">
                          <PlaceThumb place={place} photo={photo} fallback="icon" />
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
                        // 공개 범위 목록 맨 아래 "기록 수정": 맛집 상세에 들어가지 않고 바로 내 기록 수정 화면(#register/장소)으로 갑니다.
                        // 수정 버튼을 따로 두면 줄 오른쪽이 두 칸으로 쌓여 어수선해서 목록 안에 넣었습니다(2026-11-30).
                        <SelectChip
                          label={`${place.name} 공개 범위`}
                          className={`r-collection-row__visibility ${isPublic(entry) ? "is-public" : "is-private"}`}
                          value={isPublic(entry) ? "public" : "private"}
                          icon={isPublic(entry) ? "globe" : "lock"}
                          options={VISIBILITY_OPTIONS}
                          onChange={(next) => void applyChange(place.id, next === "public")}
                          action={{ label: "기록 수정", icon: "pencil", onPick: () => go("register", place.id) }}
                        />
                      )}
                    </>
                  );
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
            title={base.length ? "이 조건에 맞는 곳이 없어요" : EMPTY_COPY[filter].title}
            message={base.length ? "다른 칩을 골라 보세요." : EMPTY_COPY[filter].message}
            action={
              base.length
                ? undefined
                : filter === "wish"
                  ? { label: "내 지도에서 찾기", onClick: () => go("mymap") }
                  : { label: "기록 남기기", onClick: () => go("register") }
            }
          />
        )}
        {filter === "record" && shown.length > 0 && (
          <p className="r-swipe-hint">줄을 왼쪽으로 밀거나 꾹 누르면 지울 수 있어요.</p>
        )}
        <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
      </div>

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
