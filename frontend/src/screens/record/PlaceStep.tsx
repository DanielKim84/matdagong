import { useEffect, useMemo, useState } from "react";
import Icon from "../../components/Icon";
import KakaoPlaceList from "../../components/KakaoPlaceList";
import { EmptyState } from "../../components/ui";
import { KAKAO_PROVIDER_CODE, VISIT_RADIUS_LABEL } from "../../models/place";
import { useMyPlaceEntries } from "../me/myPlaceCollection";
import type { MyPlaceCategory } from "../mymap/myMapModel";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

/**
 * 1단계 · 장소 선택(보드 11-01): 회색 검색창 "1km 안 가게 이름을 검색해 보세요", 그 아래 가게 목록(KakaoPlaceList: 어떤 목록인지 한 줄,
 * 사진 칸 · 이름 · "분류 · 거리 · 동네", 끝에 닿으면 더 불러옴). 검색어가 없으면 지금 위치 근처 음식점·카페를 가까운 순으로,
 * 있으면 1km 안 검색 결과를 보여 주고, 고른 줄은 연한 코랄로 표시합니다(다음으로 넘어감).
 * 이미 내 기록이 있는 가게는 목록에서 빼고, 기록할 곳(탠저린)·가볼 곳(코랄)은 이름 옆 알약을 붙여 위로 올립니다.
 * 카카오 검색은 브라우저에서 카카오로 바로 가고, 내 장소는 이미 받아 둔 앱 데이터로 거르므로 서버 요청이 늘지 않습니다(2026-11-30).
 * 다른 길로 내 기록이 있는 곳을 골랐을 때는 recordValidation placeStepError가 막습니다.
 */
export default function PlaceStep({ form }: { form: RecordForm }) {
  const [isDraftsOpen, setIsDraftsOpen] = useState(false);
  const { selectedPlace, location } = form;
  const query = form.placeSearch.trim();
  const list = query ? form.placeResults : form.nearbyPlaces;
  const myPlaces = useMyPlaceEntries();
  // 카카오 가게 id → 내 장소 갈래(나 탭·내 지도와 같은 useMyPlaceEntries 기준). 기록할 곳은 아직 장소 정보가 없는 빠른 저장(drafts)도 넣습니다.
  const groupByKakaoId = useMemo(() => {
    const groups = new Map<string, MyPlaceCategory>();
    myPlaces.forEach(({ place, group }) => {
      if (place.providerCode === KAKAO_PROVIDER_CODE) groups.set(place.providerPlaceId, group);
    });
    form.drafts.forEach((draft) => {
      if (draft.providerCode === KAKAO_PROVIDER_CODE && !groups.has(draft.providerPlaceId)) {
        groups.set(draft.providerPlaceId, "visited");
      }
    });
    return groups;
  }, [myPlaces, form.drafts]);
  // 내 기록이 있는 가게는 빼고, 기록할 곳·가볼 곳은 받은 순서(가까운 순)를 지킨 채 위로 올립니다.
  const unrecorded = list.places.filter((result) => groupByKakaoId.get(result.id) !== "record");
  const listed = [
    ...unrecorded.filter((result) => groupByKakaoId.has(result.id)),
    ...unrecorded.filter((result) => !groupByKakaoId.has(result.id)),
  ];
  // 받은 쪽이 모두 내 기록이라 빈 목록이면 끝에 닿을 줄이 없으니, 남은 쪽이 있을 때 바로 이어 받습니다.
  const isAllRecorded = list.places.length > 0 && !listed.length;
  useEffect(() => {
    if (isAllRecorded && list.hasMore && !list.isLoadingMore) void list.loadMore();
  }, [isAllRecorded, list]);
  // 고른 가게가 지금 목록에 없으면(임시 저장에서 고름 등) 맨 위에 붙여 무엇을 골랐는지 보이게 합니다.
  const rows =
    selectedPlace && !listed.some((result) => result.id === selectedPlace.id) ? [selectedPlace, ...listed] : listed;

  return (
    <section className="r-record-step" aria-label="장소 고르기">
      <RecordStepTitle lead={`직접 다녀온 가게를 선택해 주세요. 지금 위치 ${VISIT_RADIUS_LABEL} 안의 가게만 보여요.`}>
        1 · 장소 선택
      </RecordStepTitle>

      {/* 빠른 저장한 곳(기록할 곳) 이어 쓰기는 검색창 위에 둡니다. 가까운 가게 목록 아래에 두면 목록이 길 때 끝까지 내려야 보여서입니다(2026-11-30). */}
      {form.drafts.length > 0 && (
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
            <b>{form.drafts.length}</b>
          </button>
          {isDraftsOpen && (
            <div className="r-record-drafts__list">
              {form.drafts.map((item) => (
                <button
                  type="button"
                  className="r-row"
                  key={`${item.providerCode}:${item.providerPlaceId}`}
                  onClick={() => {
                    form.chooseQuickDraft(item);
                    setIsDraftsOpen(false);
                  }}
                >
                  <span className="r-badge-icon is-quiet">
                    <Icon name="clock" />
                  </span>
                  <span className="r-row__copy">
                    <b>{item.placeName}</b>
                    <small>{item.address}</small>
                  </span>
                  <Icon name="chevron" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <label className="r-record-search">
        <Icon name="search" />
        <span className="visually-hidden">가게 이름 검색</span>
        <input
          value={form.placeSearch}
          placeholder={`${VISIT_RADIUS_LABEL} 안 가게 이름을 검색해 보세요`}
          enterKeyHint="search"
          autoComplete="off"
          onChange={(event) => form.changePlaceSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void form.findPlaces();
            }
          }}
        />
        {form.isSearchingPlaces && (
          <span className="r-record-search__state" role="status">
            찾는 중
          </span>
        )}
      </label>

      {rows.length > 0 && (
        <KakaoPlaceList
          label={query ? "검색 결과" : "지금 있는 곳 근처"}
          caption={
            query ? `지금 위치 ${VISIT_RADIUS_LABEL} 안 검색 결과` : `지금 위치 ${VISIT_RADIUS_LABEL} 안 · 가까운 순`
          }
          places={rows}
          selectedId={selectedPlace?.id ?? null}
          onSelect={form.choosePlace}
          location={location}
          query={query}
          hasMore={list.hasMore}
          isLoadingMore={list.isLoadingMore}
          onLoadMore={() => void list.loadMore()}
          endNote={query ? "" : "찾는 가게가 안 보이면 위에서 이름으로 검색해 보세요."}
          badgeOf={(result) => {
            const group = groupByKakaoId.get(result.id);
            if (group === "wish") return <em className="r-record-result__badge is-wish">가볼 곳</em>;
            if (group === "visited") return <em className="r-record-result__badge is-visited">기록할 곳</em>;
            return null;
          }}
        />
      )}

      {query && form.hasSearched && !form.isSearchingPlaces && !rows.length && !form.placeResults.hasMore && (
        <EmptyState
          className="r-record-empty"
          title={
            form.placeResults.places.length
              ? `‘${query}’은(는) 이미 기록한 곳이에요`
              : `${VISIT_RADIUS_LABEL} 안에서 ‘${query}’을(를) 찾지 못했어요`
          }
          message={
            form.placeResults.places.length
              ? "고치려면 나 탭의 내 기록에서 ‘수정’을 눌러 주세요."
              : "가게 근처에서 다시 검색하거나, 이름을 조금 다르게 적어 보세요."
          }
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
