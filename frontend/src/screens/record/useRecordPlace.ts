import { useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import { useCurrentLocation } from "../../hooks/useCurrentLocation";
import { usePlaceSearch } from "../../hooks/usePlaceSearch";
import { useKakaoMatches } from "../../hooks/useKakaoMatches";
import { kakaoPlaceFromPlace, kakaoPlaceFromQuickDraft, type QuickPlaceDraft } from "../../services/places";
import { clearRegisterDraft, type RegisterDraftForm } from "../../services/registerDraft";
import { VISIT_RADIUS_LABEL, VISIT_RADIUS_METERS, type Place } from "../../models/place";
import { distanceMeters, kakaoPlaceAddress, kakaoPlaceCoordinates, type Coordinates } from "../../utils/geo";
import { hasPlaceHandoff, takePlaceDetailHandoff, takeQuickPlaceHandoff } from "./recordHandoff";
import { useQuickDrafts } from "./useQuickDrafts";

/**
 * 기록할 장소 고르기: 현재 위치·카카오 검색·임시 저장한 장소·다른 화면이 넘긴 장소와,
 * 하트로 저장만 한 장소를 방문 기록으로 바꿀 때의 직접 방문 확인을 맡습니다.
 */
export function useRecordPlace({
  draft,
  editPlace,
  isEditing,
  setError,
}: {
  draft?: RegisterDraftForm;
  editPlace?: Place;
  isEditing: boolean;
  setError: (message: string) => void;
}) {
  const { likedPlaceIds, recordedPlaceIds } = useAppData();

  const [selectedPlace, setSelectedPlace] = useState<KakaoPlaceResult | null>(() =>
    draft ? draft.selectedPlace : editPlace ? kakaoPlaceFromPlace(editPlace) : null,
  );
  const [name, setName] = useState(() => (draft ? draft.name : (editPlace?.name ?? "")));
  const [address, setAddress] = useState(() => (draft ? draft.address : (editPlace?.address ?? "")));
  const [coordinates, setCoordinates] = useState<Coordinates | null>(() =>
    draft ? draft.coordinates : editPlace ? { latitude: editPlace.latitude, longitude: editPlace.longitude } : null,
  );
  const [isVisitConfirmed, setIsVisitConfirmed] = useState(() => draft?.visitedConfirmed ?? false);
  const [isVisitPromptOpen, setIsVisitPromptOpen] = useState(false);
  // 다른 화면이 가게를 정해 넘겼으면 장소 단계를 건너뛰고 사진·메뉴부터 시작합니다.
  const [shouldSkipPlaceStep, setShouldSkipPlaceStep] = useState(false);
  // 수정인데 고른 가게를 알 수 없으면(보관한 입력의 가게 값이 깨진 경우) 장소부터 다시 고르게 합니다.
  const [hasPlaceStep] = useState(() => !isEditing || !selectedPlace);

  const { location, locationMessage, refreshLocation } = useCurrentLocation(
    `직접 방문한 곳만 기록할 수 있도록 현재 위치 ${VISIT_RADIUS_LABEL} 안에서 찾아요.`,
    hasPlaceStep,
  );
  const search = usePlaceSearch({ location, setError });
  const quickDrafts = useQuickDrafts({ isEnabled: !isEditing });

  // 고른 카카오 가게가 맛다공에 있으면 그 장소입니다(서버 MyPlaceService.lookup). 하트했는지·이미 내 기록이 있는지를 이것으로 봅니다.
  const selectedMatch = useKakaoMatches(selectedPlace ? [selectedPlace.id] : []).get(selectedPlace?.id ?? "");
  const selectedLikedPlace =
    selectedMatch && likedPlaceIds.includes(selectedMatch.place.id) ? selectedMatch.place : undefined;
  const isSelectedRecorded =
    !!selectedMatch && (selectedMatch.category === "RECORD" || recordedPlaceIds.includes(selectedMatch.place.id));

  // 하트로 저장만 한 장소를 고르면 직접 방문했는지 먼저 확인합니다(맛다공 장소를 찾은 뒤 열림).
  const selectedLikedPlaceId = selectedLikedPlace?.id;
  useEffect(() => {
    if (selectedLikedPlaceId && !isVisitConfirmed) setIsVisitPromptOpen(true);
  }, [selectedLikedPlaceId, isVisitConfirmed]);

  useEffect(() => {
    // 다른 화면에서 새 등록을 요청했다면 이전에 보관한 입력은 더 이상 복원하지 않습니다.
    if (hasPlaceHandoff()) clearRegisterDraft();
    // 맛집 상세에서 넘어온 가게: 상세가 다녀온 근거를 확인한 뒤에만 넘기므로 바로 사진·메뉴부터 시작합니다.
    const detail = takePlaceDetailHandoff();
    if (detail) {
      choosePlace(detail.place, true, true);
      setShouldSkipPlaceStep(true);
      return;
    }
    // 빠른 저장에서 넘어온 장소는 그 가게에서 저장한 것(서버가 다녀온 곳으로 남김)이라 방문 확인된 것으로 보고
    // 바로 사진·메뉴부터 시작합니다. 가볼 곳으로도 하트한 가게라도 "다녀오셨나요?"를 다시 묻지 않습니다.
    const quickPlace = takeQuickPlaceHandoff();
    if (quickPlace) {
      choosePlace(quickPlace, true, true);
      setShouldSkipPlaceStep(true);
    }
  }, []);

  /**
   * 장소를 고릅니다. 빠른 저장·다른 화면에서 넘어온 장소는 이미 다녀온 근거가 있어
   * 거리 확인을 건너뛰고(shouldSkipDistanceCheck) 방문 확인된 것으로 둡니다(isVisitAlreadyConfirmed).
   */
  function choosePlace(
    result: KakaoPlaceResult,
    shouldSkipDistanceCheck = false,
    isVisitAlreadyConfirmed = false,
  ): boolean {
    // 직접 방문한 장소만 기록하도록 지금 위치 VISIT_RADIUS_METERS 안의 장소만 고를 수 있습니다.
    if (
      !shouldSkipDistanceCheck &&
      (!location || distanceMeters(location, kakaoPlaceCoordinates(result)) > VISIT_RADIUS_METERS)
    ) {
      setError(`현재 위치에서 ${VISIT_RADIUS_LABEL} 안에 있는 가게만 기록할 수 있어요.`);
      return false;
    }
    search.resetSearch();
    setSelectedPlace(result);
    setIsVisitConfirmed(isVisitAlreadyConfirmed);
    // 하트한 곳이면 맛다공 장소를 찾은 뒤 위 효과가 방문 확인을 엽니다.
    setIsVisitPromptOpen(false);
    setName(result.place_name);
    setAddress(kakaoPlaceAddress(result));
    setCoordinates(kakaoPlaceCoordinates(result));
    setError("");
    return true;
  }

  /** 1단계의 빠른 저장한 곳: 그 가게에서 저장한 곳이라 넘어온 빠른 저장과 같이 거리 확인 없이 방문 확인된 것으로 고릅니다. */
  function chooseQuickDraft(item: QuickPlaceDraft) {
    choosePlace(kakaoPlaceFromQuickDraft(item), true, true);
  }

  function clearPlace() {
    setSelectedPlace(null);
    setIsVisitConfirmed(false);
    setIsVisitPromptOpen(false);
    setName("");
    setAddress("");
    setCoordinates(null);
  }

  function confirmVisit() {
    setIsVisitConfirmed(true);
    setIsVisitPromptOpen(false);
  }

  function cancelLikedPlaceRegistration() {
    clearPlace();
    setError("직접 방문하기 전에는 이 장소의 맛집 기록을 작성할 수 없어요.");
  }

  return {
    hasPlaceStep,
    location,
    locationMessage,
    refreshLocation,
    placeSearch: search.placeSearch,
    changePlaceSearch: search.changePlaceSearch,
    placeResults: search.placeResults,
    nearbyPlaces: search.nearbyPlaces,
    isNearbyFailed: search.isNearbyFailed,
    isNearbyEmpty: search.isNearbyEmpty,
    retryNearby: search.retryNearby,
    hasSearched: search.hasSearched,
    isSearchingPlaces: search.isSearchingPlaces,
    findPlaces: search.findPlaces,
    choosePlace,
    chooseQuickDraft,
    selectedPlace,
    name,
    address,
    coordinates,
    drafts: quickDrafts.drafts,
    quickDrafts,
    selectedLikedPlace,
    isSelectedRecorded,
    isVisitConfirmed,
    isVisitPromptOpen,
    shouldSkipPlaceStep,
    confirmVisit,
    cancelLikedPlaceRegistration,
  };
}
