import { useEffect, useMemo, useState } from "react";
import SearchField from "../../components/SearchField";
import Icon from "../../components/Icon";
import KakaoPlaceList from "../../components/KakaoPlaceList";
import RetryNote from "../../components/RetryNote";
import { EmptyState, Skeleton } from "../../components/ui";
import { orderByMyPlaces, useKakaoPlaceGroups } from "../../hooks/useKakaoMatches";
import { NEARBY_EMPTY_MESSAGE } from "../../hooks/usePlaceSearch";
import { kakaoPlaceFromQuickDraft } from "../../services/places";
import { VISIT_RADIUS_LABEL } from "../../models/place";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

/**
 * 1단계 · 장소 선택(보드 11-01): 회색 검색창 "1km 안 가게 이름을 검색해 보세요", 그 아래 가게 목록(KakaoPlaceList: 어떤 목록인지 한 줄,
 * 사진 칸 · 이름 · "분류 · 거리 · 동네", 끝에 닿으면 더 불러옴). 검색어가 없으면 지금 위치 근처 음식점·카페를 가까운순으로,
 * 있으면 1km 안 검색 결과를 보여 주고, 고른 줄은 연한 코랄로 표시합니다(다음으로 넘어감).
 * 이미 내 기록이 있는 가게는 목록에서 빼고, 기록할 곳(탠저린)·가볼 곳(코랄)은 이름 옆 알약을 붙여 위로 올립니다.
 * 카카오 검색은 브라우저에서 카카오로 바로 가고, 보이는 가게의 내 갈래는 서버에 한 번 묻습니다(MyPlaceService.lookup, 2026-12-22 점검 7번).
 * 다른 길로 내 기록이 있는 곳을 골랐을 때는 recordValidation placeStepError가 막습니다.
 * 검색어가 없을 때 근처 목록 자리는 빠른 저장(QuickPlaceScreen)과 같은 세 상태로 그립니다: 받는 중 뼈대 · 못 받으면 "다시 불러오기" ·
 * 1km 안에 가게가 없으면 안내 한 줄(usePlaceSearch).
 */
export default function PlaceStep({ form }: { form: RecordForm }) {
  const [isDraftsOpen, setIsDraftsOpen] = useState(false);
  const { selectedPlace, location } = form;
  const query = form.placeSearch.trim();
  const list = query ? form.placeResults : form.nearbyPlaces;
  // 카카오 가게 → 내 장소 갈래. 내 기록이 있는 가게는 빼고 기록할 곳·가볼 곳은 위로(빠른 저장 목록과 같음, hooks/useKakaoMatches).
  const { groups, matches } = useKakaoPlaceGroups(list.places.map((place) => place.id));
  const listed = orderByMyPlaces(list.places, groups);
  // 받은 쪽이 모두 내 기록이라 빈 목록이면 끝에 닿을 줄이 없으니, 남은 쪽이 있을 때 바로 이어 받습니다.
  const isAllRecorded = list.places.length > 0 && !listed.length;
  useEffect(() => {
    if (isAllRecorded && list.hasMore && !list.isLoadingMore && !list.isMoreFailed) void list.loadMore();
  }, [isAllRecorded, list]);
  // 고른 가게가 지금 목록에 없으면(임시 저장에서 고름 등) 맨 위에 붙여 무엇을 골랐는지 보이게 합니다.
  const rows =
    selectedPlace && !listed.some((result) => result.id === selectedPlace.id) ? [selectedPlace, ...listed] : listed;
  // 빠른 저장한 곳은 모두 다녀온 곳이라 같은 알약을 붙입니다. 목록은 서버가 20곳씩 나눠 줍니다(useQuickDrafts).
  const quickDrafts = form.quickDrafts;
  const draftPlaces = useMemo(() => form.drafts.map(kakaoPlaceFromQuickDraft), [form.drafts]);
  const draftGroups = useMemo(() => new Map(draftPlaces.map((place) => [place.id, "visited" as const])), [draftPlaces]);

  return (
    <section className="r-record-step" aria-label="장소 고르기">
      <RecordStepTitle lead={`직접 다녀온 가게를 선택해 주세요. 지금 위치 ${VISIT_RADIUS_LABEL} 안의 가게만 보여요.`}>
        1 · 장소 선택
      </RecordStepTitle>

      {/* 빠른 저장한 곳(기록할 곳) 이어 쓰기는 검색창 위에 둡니다. 가까운 가게 목록 아래에 두면 목록이 길 때 끝까지 내려야 보여서입니다(2026-11-30). */}
      {quickDrafts.total > 0 && (
        <div className="r-record-drafts">
          <button
            type="button"
            className="r-record-drafts__toggle"
            aria-expanded={isDraftsOpen}
            onClick={() => setIsDraftsOpen((isOpen) => !isOpen)}
          >
            <span>
              <Icon name="clock" />
              빠른 저장한 곳 이어서 쓰기
            </span>
            <b>{quickDrafts.total}</b>
          </button>
          {/* 펼친 목록은 아래 가게 목록과 같은 카드(사진 칸 · 이름 + "다녀온 곳" · "분류 · 거리 · 동네")입니다. */}
          {isDraftsOpen && (
            <KakaoPlaceList
              label="빠른 저장한 곳"
              places={draftPlaces}
              selectedId={null}
              onSelect={(place) => {
                const item = form.drafts.find((draft) => draft.providerPlaceId === place.id);
                if (item) form.chooseQuickDraft(item);
                setIsDraftsOpen(false);
              }}
              location={location}
              hasMore={quickDrafts.hasMore}
              isLoadingMore={quickDrafts.isLoadingMore}
              isMoreFailed={quickDrafts.isMoreFailed}
              onLoadMore={quickDrafts.loadMore}
              groups={draftGroups}
            />
          )}
        </div>
      )}

      <SearchField
        label="가게 이름 검색"
        value={form.placeSearch}
        onChange={form.changePlaceSearch}
        placeholder={`${VISIT_RADIUS_LABEL} 안 가게 이름을 검색해 보세요`}
        onSubmit={() => void form.findPlaces()}
        isSearching={form.isSearchingPlaces}
      />

      {rows.length > 0 && (
        <KakaoPlaceList
          label={query ? "검색 결과" : "지금 있는 곳 근처"}
          caption={
            query ? `지금 위치 ${VISIT_RADIUS_LABEL} 안 검색 결과` : `지금 위치 ${VISIT_RADIUS_LABEL} 안 · 가까운순`
          }
          places={rows}
          selectedId={selectedPlace?.id ?? null}
          onSelect={form.choosePlace}
          location={location}
          query={query}
          hasMore={list.hasMore}
          isLoadingMore={list.isLoadingMore}
          isMoreFailed={list.isMoreFailed}
          onLoadMore={() => void list.loadMore()}
          endNote={query ? "" : "찾는 가게가 안 보이면 위에서 이름으로 검색해 보세요."}
          groups={groups}
          matches={matches}
        />
      )}

      {/* 근처 목록(검색어 없음)을 받는 중 · 못 받음 · 가게 없음. 검색 중일 때의 빈 결과는 아래 안내가 맡습니다. */}
      {!query &&
        location &&
        !rows.length &&
        (form.nearbyPlaces.isLoading || (isAllRecorded && list.hasMore) ? (
          <Skeleton count={3} label="근처 가게를 찾고 있어요…" />
        ) : form.isNearbyFailed ? (
          <RetryNote message="근처 가게를 불러오지 못했어요." onRetry={form.retryNearby} />
        ) : form.isNearbyEmpty ? (
          <p className="r-muted r-quick-screen__empty">{NEARBY_EMPTY_MESSAGE}</p>
        ) : null)}

      {query && form.hasSearched && !form.isSearchingPlaces && !rows.length && !form.placeResults.hasMore && (
        <EmptyState
          icon="search"
          className="r-record-empty"
          title={
            form.placeResults.places.length
              ? `‘${query}’은(는) 이미 기록한 곳이에요`
              : `${VISIT_RADIUS_LABEL} 안에서 ‘${query}’을(를) 찾지 못했어요`
          }
          message={
            form.placeResults.places.length
              ? "고치려면 나 탭 내 기록에서 공개 범위 칩을 눌러 ‘기록 수정’을 골라 주세요."
              : "가게 근처에서 다시 검색하거나, 이름을 조금 다르게 적어 보세요."
          }
          action={{ label: "검색어 지우기", onClick: () => form.changePlaceSearch("") }}
        />
      )}

      {!location && (
        <div className="r-record-location">
          <Icon name="locate" />
          <span>{form.locationMessage}</span>
          <button type="button" className="r-text-button" onClick={form.refreshLocation}>
            다시 확인
          </button>
        </div>
      )}
    </section>
  );
}
