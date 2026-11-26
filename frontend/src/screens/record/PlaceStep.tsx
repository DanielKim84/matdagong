import { useState } from "react";
import Icon from "../../components/Icon";
import KakaoPlaceList from "../../components/KakaoPlaceList";
import { EmptyState } from "../../components/ui";
import { VISIT_RADIUS_LABEL } from "../../models/place";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

/**
 * 1단계 · 장소 선택(보드 11-01): 회색 검색창 "1km 안 가게 이름을 검색해 보세요", 그 아래 가게 목록(KakaoPlaceList: 어떤 목록인지 한 줄,
 * 사진 칸 · 이름 · "분류 · 거리 · 동네", 끝에 닿으면 더 불러옴). 검색어가 없으면 지금 위치 근처 음식점·카페를 가까운 순으로,
 * 있으면 1km 안 검색 결과를 보여 주고, 고른 줄은 연한 코랄로 표시합니다(다음으로 넘어감).
 */
export default function PlaceStep({ form }: { form: RecordForm }) {
  const [isDraftsOpen, setIsDraftsOpen] = useState(false);
  const { selectedPlace, location } = form;
  const query = form.placeSearch.trim();
  const list = query ? form.placeResults : form.nearbyPlaces;
  const listed = list.places;
  // 고른 가게가 지금 목록에 없으면(임시 저장에서 고름 등) 맨 위에 붙여 무엇을 골랐는지 보이게 합니다.
  const rows =
    selectedPlace && !listed.some((result) => result.id === selectedPlace.id) ? [selectedPlace, ...listed] : listed;

  return (
    <section className="r-record-step" aria-label="장소 고르기">
      <RecordStepTitle lead={`직접 다녀온 가게를 선택해 주세요. 지금 위치 ${VISIT_RADIUS_LABEL} 안의 가게만 보여요.`}>
        1 · 장소 선택
      </RecordStepTitle>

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
        />
      )}

      {query && form.hasSearched && !form.isSearchingPlaces && !form.placeResults.places.length && (
        <EmptyState
          className="r-record-empty"
          title={`${VISIT_RADIUS_LABEL} 안에서 ‘${query}’을(를) 찾지 못했어요`}
          message="가게 근처에서 다시 검색하거나, 이름을 조금 다르게 적어 보세요."
        />
      )}

      {form.drafts.length > 0 && (
        <div className="r-record-drafts">
          <button
            type="button"
            className="r-record-drafts__toggle"
            aria-expanded={isDraftsOpen}
            onClick={() => setIsDraftsOpen((isOpen) => !isOpen)}
          >
            <span>임시 저장한 장소 이어서 쓰기</span>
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
