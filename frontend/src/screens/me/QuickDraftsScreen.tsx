import { useState } from "react";
import { RETRY_LATER_MESSAGE } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceThumb from "../../components/PlaceThumb";
import Sheet from "../../components/Sheet";
import SwipeRow from "../../components/SwipeRow";
import { EmptyState, PageIntro, Segmented, Skeleton, TopBar } from "../../components/ui";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { kakaoPlaceFromPlace, kakaoPlaceFromQuickDraft } from "../../services/places";
import { placePhoto, placeRowMeta } from "../../models/place";
import { MY_PLACE_CATEGORY_ICONS } from "../../models/myPlace";
import { placeQuote } from "../../models/recordReason";
import { countByPeriodGroups, groupByPeriod, PERIODS } from "../../utils/dateGroups";
import { STORAGE_KEYS, writeStorageJson } from "../../utils/storage";
import { useQuickPlaceDrafts, type ToRecordItem } from "./useQuickPlaceDrafts";

/** 위 탭: 보드의 세 기간(오늘 | 최근 7일 | 그 전) 앞에 "전체"를 더해 처음에는 전체를 엽니다(전체에서는 기간마다 띠로 나눔). */
const TABS = ["전체", ...PERIODS] as const;
type Tab = (typeof TABS)[number];

/**
 * 기록할 곳(#drafts, 보드 13-03, 지우기 시트 14-03): 다녀왔지만 아직 기록을 안 쓴 곳의 할 일 목록입니다. 나 탭 숫자 칸의
 * "기록할 곳"으로 엽니다(내 지도에서는 같은 곳을 "다녀온 곳" 갈래로 부름). 빠른 저장한 곳과 기록을 지운 곳이 함께 들어가고,
 * 기록을 남기면 내 기록으로, 별로였어요를 고르면 별로였던 곳으로 옮겨져 한 장소는 한 목록에만 나옵니다.
 * 큰 제목과 설명, 회색 안내, "전체 | 오늘 | 최근 7일 | 그 전" 탭(처음은 전체), 기간 띠("오늘 · 11월 27일 (금) 2곳", 전체에서는
 * 기간마다 띠), 가게 줄(사진 · 이름 · "분류 · 거리 · 동네"(placeRowMeta) · 주황 "방문만 저장됨/기록 없음" · 코랄 "기록하기")입니다.
 * 줄을 왼쪽으로 밀거나 꾹 누르면 "지우기"(SwipeRow, 알림과 같음)가 나오고, 누르면 그냥 지우기(다녀온 곳에서 빠짐) · 별로였어요를
 * 고르는 시트를 엽니다. 기간 탭은 서버가 거르고 20곳씩 나눠 줍니다(useQuickPlaceDrafts).
 */
export default function QuickDraftsScreen() {
  const [tab, setTab] = useState<Tab>("전체");
  const { list, items, error, deletingKey, remove } = useQuickPlaceDrafts(tab === "전체" ? null : tab);
  const [swipedKey, setSwipedKey] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ToRecordItem | null>(null);
  // 띠의 "N곳"은 받은 만큼이 아니라 기간 전체 수입니다(서버가 센 날마다 수, 다른 나 탭 목록과 같은 countByPeriodGroups).
  const counts = list.first ? countByPeriodGroups(list.first.dayCounts, list.first.totalCount) : null;
  const shown = items;
  const bands = groupByPeriod(shown, (item) => item.at);
  // 제목의 N곳은 기간과 상관없는 기록할 곳 전체 수입니다(탭을 바꿔 다시 받는 동안은 앞 값).
  const allCount = (list.first ?? list.previous)?.allCount ?? 0;
  const isLoading = !shown.length && list.status === "loading";
  const listError = !shown.length && list.status === "failed";

  return (
    <main className="r-screen r-me-drafts">
      <TopBar title="기록할 곳" fallback="my" variant="plain" />
      <div className="r-me-body">
        <PageIntro
          // 처음부터 못 받았으면 수를 모르므로 "0곳"이라 하지 않습니다.
          title={listError && !list.previous ? "기록할 곳" : `기록할 곳 ${allCount}곳`}
          message="다녀온 곳에서 추천 기록을 이어 써보세요."
          icon={MY_PLACE_CATEGORY_ICONS.visited}
        />
        <p className="r-info-note">
          <Icon name="info" />
          다녀왔지만 아직 기록하지 않은 곳이에요.
        </p>
        {/* 지우기 실패만 빨간 상자로 알리고, 불러오기 실패는 다른 나 탭 목록처럼 탭 아래 경고 + "다시 불러오기"로 둡니다. */}
        {error && (
          <p className="r-error-box" role="alert">
            {error}
          </p>
        )}
        {isLoading && !list.previous ? (
          <Skeleton shape="card" count={3} label="기록할 곳을 불러오고 있어요…" />
        ) : (
          // 기록할 곳이 없어도 기간 탭은 늘 두고, 그 아래에만 빈 안내를 둡니다(다른 목록 화면과 같음).
          <>
            <Segmented<Tab>
              variant="pills"
              label="다녀온 날"
              value={tab}
              onChange={setTab}
              options={TABS.map((value) => ({ value, label: value }))}
            />
            {isLoading ? (
              <Skeleton shape="card" count={3} label="기록할 곳을 불러오고 있어요…" />
            ) : listError ? (
              <EmptyState
                tone="error"
                title="기록할 곳을 불러오지 못했어요"
                message={RETRY_LATER_MESSAGE}
                action={{ label: "다시 불러오기", onClick: list.retry }}
              />
            ) : !allCount && !shown.length ? (
              !error && (
                <EmptyState
                  icon={MY_PLACE_CATEGORY_ICONS.visited}
                  title="아직 기록할 곳이 없어요"
                  message="가게에 도착했을 때 내 지도의 ‘기록하기 → 빠른 저장’으로 장소만 먼저 남겨 두면 이곳에 모여요."
                  action={{ label: "기록 남기기", onClick: () => go("register") }}
                />
              )
            ) : bands.length ? (
              bands.map((band) => (
                <section className="r-me-recent-group" key={band.key} aria-label={band.label}>
                  <p className="r-date-band">
                    {band.label} <small>{counts?.[band.key as keyof typeof counts] ?? band.items.length}곳</small>
                  </p>
                  <ul className="r-collection-rows r-collection-rows--cards">
                    {band.items.map((item) => (
                      <ToRecordRow
                        key={item.key}
                        item={item}
                        isDeleting={deletingKey === item.key}
                        isSwiped={swipedKey === item.key}
                        onSwipe={(isOpen) => setSwipedKey(isOpen ? item.key : null)}
                        onDelete={() => {
                          setSwipedKey(null);
                          setRemoving(item);
                        }}
                      />
                    ))}
                  </ul>
                </section>
              ))
            ) : (
              <EmptyState icon={MY_PLACE_CATEGORY_ICONS.visited} title="이 기간에 다녀온 곳이 없어요" />
            )}
            <ListMore
              hasMore={list.hasMore}
              onMore={list.loadMore}
              itemCount={shown.length}
              isLoading={list.isLoadingMore}
              isFailed={list.isMoreFailed}
            />
            {shown.length > 0 && <p className="r-swipe-hint">줄을 왼쪽으로 밀거나 꾹 누르면 지울 수 있어요.</p>}
          </>
        )}
      </div>
      {removing && (
        <RemoveSheet
          item={removing}
          onClose={() => setRemoving(null)}
          onChoose={(asDisliked) => {
            setRemoving(null);
            void remove(removing, asDisliked);
          }}
        />
      )}
    </main>
  );
}

/** 이 가게로 채운 기록하기를 엽니다(다녀온 곳이라 위치 확인 없이). 빠른 저장은 그 저장으로, 아니면 맛집 상세와 같은 방법으로 넘깁니다. */
function continueRecord(item: ToRecordItem) {
  if (item.draft) {
    writeStorageJson(STORAGE_KEYS.quickPlaceHandoff, kakaoPlaceFromQuickDraft(item.draft), "session");
    go("register");
    return;
  }
  const kakaoPlace = kakaoPlaceFromPlace(item.place);
  if (!kakaoPlace) {
    go("place", item.placeId);
    return;
  }
  writeStorageJson(STORAGE_KEYS.placeDetailHandoff, { place: kakaoPlace }, "session");
  go("register");
}

/**
 * 기록할 곳을 지울 때 고르는 시트(하트의 가볼 곳에서 빼기 시트 LikeChoiceSheet와 같은 모양): 그냥 지우기 · 별로였어요.
 */
function RemoveSheet({
  item,
  onClose,
  onChoose,
}: {
  item: ToRecordItem;
  onClose: () => void;
  onChoose: (asDisliked: boolean) => void;
}) {
  const [asDisliked, setAsDisliked] = useState(false);
  const options = [
    { value: false, title: "지우기", description: "다녀온 곳에서 빠지고 되돌릴 수 없어요." },
    {
      value: true,
      title: "별로였어요",
      description: "별로였던 곳으로 옮기고 지도에서 빼요. 나중에 되돌릴 수 있어요.",
    },
  ];
  return (
    <Sheet title="기록할 곳에서 빼기" onClose={onClose} className="r-choice-sheet">
      <p className="r-choice-sheet__lead">‘{item.name}’을(를) 어떻게 정리할까요?</p>
      <div className="r-options" role="radiogroup" aria-label="기록할 곳 정리 방법">
        {options.map((option) => (
          <button
            key={option.title}
            type="button"
            role="radio"
            aria-checked={asDisliked === option.value}
            className={`r-option r-option--stacked ${asDisliked === option.value ? "is-on" : ""}`}
            onClick={() => setAsDisliked(option.value)}
          >
            <span className="r-option__radio" aria-hidden="true" />
            <span className="r-option__copy">
              <b>{option.title}</b>
              <small>{option.description}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="r-choice-sheet__actions">
        <button type="button" className="r-button r-button--secondary" onClick={onClose}>
          취소
        </button>
        <button type="button" className="r-button r-button--primary" onClick={() => onChoose(asDisliked)}>
          확인
        </button>
      </div>
    </Sheet>
  );
}

function ToRecordRow({
  item,
  isDeleting,
  isSwiped,
  onSwipe,
  onDelete,
}: {
  item: ToRecordItem;
  isDeleting: boolean;
  isSwiped: boolean;
  onSwipe: (isOpen: boolean) => void;
  onDelete: () => void;
}) {
  const position = useGrantedPosition();
  // 다른 나 탭 목록과 같은 "분류 · 거리 · 동네"(placeRowMeta)
  const meta = placeRowMeta(item.place, position);
  return (
    <SwipeRow
      isOpen={isSwiped}
      onOpenChange={onSwipe}
      mainClassName="r-collection-row r-me-draft-row"
      action={{
        label: "지우기",
        icon: "trash",
        ariaLabel: `${item.name} 기록할 곳에서 빼기`,
        onClick: onDelete,
        isDisabled: isDeleting,
      }}
    >
      <span className="r-collection-row__photo">
        <PlaceThumb place={item.place} photo={placePhoto(item.place)} fallback="icon" />
      </span>
      <span className="r-collection-row__copy">
        <b>{item.name}</b>
        {meta && <small className="r-list-meta">{meta}</small>}
        {/* 맛객 기록이 있는 가게면 다른 목록 카드처럼 한 줄 추천을 둡니다. */}
        {placeQuote(item.place) && <q>{placeQuote(item.place)}</q>}
        {/* 다녀온 곳 주황 알약(내 지도 다녀온 곳과 같은 색). 빠른 저장한 곳은 주황, 기록을 지운 곳은 흙빛 알약으로 나눕니다. */}
        <em className={item.draft ? "is-visited" : "is-visited is-unrecorded"}>
          {item.draft ? "방문만 저장됨" : "기록 없음"}
        </em>
      </span>
      <span className="r-me-draft-row__actions">
        <button
          type="button"
          className="r-card-action r-card-action--primary"
          onClick={() => continueRecord(item)}
          aria-label={`${item.name} 맛집 기록 이어 쓰기`}
        >
          <Icon name="pencil" />
          기록하기
        </button>
      </span>
    </SwipeRow>
  );
}
