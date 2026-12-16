import { isVisitCondition, type VisitCondition } from "../../models/place";
import { isRecord, readStorageJson, STORAGE_KEYS, writeStorageJson } from "../../utils/storage";
import { DEFAULT_FILTERS, SCOPE_OPTIONS, type DiscoverFilters, type SortOrder } from "./discoverModel";

/**
 * 발견 화면이 탭 저장소(sessionStorage)에 남기는 화면 상태입니다. 상세 화면을 다녀와도 그대로 이어 봅니다.
 * storeSearchQuery는 검색 결과 아래 "맛객 기록 없는 가게"를 펼친 검색어입니다(같은 검색어로 돌아오면 펼친 채로).
 */
type StoredState = { filters: DiscoverFilters; sort: SortOrder; storeSearchQuery: string };

/** 고른 조건과 정렬을 되살립니다. 저장된 값은 알려진 값만 골라 씁니다. */
export function loadStoredState(): StoredState {
  const stored = readStorageJson(STORAGE_KEYS.discoverState, "session");
  if (!isRecord(stored)) return { filters: DEFAULT_FILTERS, sort: "priority", storeSearchQuery: "" };
  const filters = isRecord(stored.filters) ? stored.filters : {};
  return {
    filters: {
      scope: SCOPE_OPTIONS.find((option) => option.value === filters.scope)?.value ?? "all",
      cuisine: typeof filters.cuisine === "string" ? filters.cuisine : "",
      tags: Array.isArray(filters.tags) ? filters.tags.filter((tag): tag is string => typeof tag === "string") : [],
      conditions: Array.isArray(filters.conditions)
        ? filters.conditions.filter(
            (condition): condition is VisitCondition => typeof condition === "string" && isVisitCondition(condition),
          )
        : [],
    },
    sort: stored.sort === "distance" ? "distance" : "priority",
    storeSearchQuery: typeof stored.storeSearchQuery === "string" ? stored.storeSearchQuery : "",
  };
}

/** 저장소를 쓸 수 없어도 화면은 그대로 동작합니다. */
export function saveStoredState(state: StoredState) {
  writeStorageJson(STORAGE_KEYS.discoverState, state, "session");
}
