import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { useNotificationDialog } from "../../components/NotificationDialog";
import { ApiError, isSessionExpiredError } from "../../services/http";
import type { RegisterDraftForm } from "../../services/registerDraft";
import type { QuickPlaceDraft } from "../../services/places";
import { isMyTaster, type Place } from "../../models/place";
import { accountIdFromAccessToken } from "../../utils/accessToken";
import { errorMessage } from "../../utils/errorMessage";
import { EDIT_RECORD_STEPS, NEW_RECORD_STEPS, VALIDATED_STEPS, isMenuStarted, type RecordStep } from "./recordModel";
import { buildNewPlace } from "./recordPayload";
import { recordStepError } from "./recordValidation";
import { useDraftBackup } from "./useDraftBackup";
import { useRecordMenus } from "./useRecordMenus";
import { useRecordPhotos } from "./useRecordPhotos";
import { useRecordPlace } from "./useRecordPlace";
import { useRecordStory } from "./useRecordStory";
import { useRecordTaste } from "./useRecordTaste";
import { useRestoredDraft } from "./useRestoredDraft";

type RecordSubmitResult = { isSaved: true; placeId: string } | { isSaved: false; step?: RecordStep };

/**
 * 기록하기(새 기록·수정)의 입력 상태를 모읍니다. 장소·사진·메뉴·취향·추천 이유는 각 훅이 맡고,
 * 이 훅은 로그인 만료 대비 보관, 단계 검사, 저장을 맡습니다. 화면은 단계별 컴포넌트로 나눠 이 훅을 씁니다.
 * 수정할 기록을 아직 불러오는 중이면 RecordScreen이 이 화면을 그리지 않으므로, editPlace에는 늘 내 기록이 있습니다.
 */
export function useRecordForm({ editPlace }: { editPlace?: Place }) {
  const app = useAppData();
  const { confirm } = useNotificationDialog();
  const editRecord = editPlace?.tasters.find(isMyTaster);
  const isEditing = !!editPlace && !!editRecord;
  const draftEditPlaceId = isEditing && editPlace ? editPlace.id : null;
  const accountId = accountIdFromAccessToken(app.accessToken);
  const { restoredDraft, draftNotice, dismissDraftNotice } = useRestoredDraft({
    accountId,
    editPlaceId: draftEditPlaceId,
  });
  const draft = restoredDraft?.form;

  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  // 마지막 저장 실패를 같은 입력으로 다시 보내 풀릴 수 있는지입니다. 403(신고로 가려진 맛객 등)·409(이미 기록한 곳 등)는
  // 재시도해도 같으므로 RecordFlow가 재시도 버튼 없이 서버 문구만 보여 줍니다.
  const [canRetrySave, setCanRetrySave] = useState(true);
  const { hasPlaceStep, ...placeForm } = useRecordPlace({ draft, editPlace, isEditing, setError });
  const { resetPhotos, ...photoForm } = useRecordPhotos({ draft, editRecord, setError });
  const { resetMenus, ...menuForm } = useRecordMenus({ draft, editRecord, setError });
  const { resetTaste, ...tasteForm } = useRecordTaste({
    draft,
    editPlace,
    editRecord,
    placeCategory: placeForm.selectedPlace?.category_name,
  });
  const { resetStory, ...storyForm } = useRecordStory({ draft, editRecord });
  const steps = hasPlaceStep ? NEW_RECORD_STEPS : EDIT_RECORD_STEPS;

  const draftForm: RegisterDraftForm = {
    editPlaceId: draftEditPlaceId,
    selectedPlace: placeForm.selectedPlace,
    name: placeForm.name,
    address: placeForm.address,
    coordinates: placeForm.coordinates,
    reason: storyForm.reason,
    menus: menuForm.menus,
    tags: tasteForm.tags,
    visitConditions: tasteForm.visitConditions,
    visibility: storyForm.visibility,
    photos: photoForm.photos,
    visitedConfirmed: placeForm.isVisitConfirmed,
  };
  const { isDirty, persistDraft, discardDraft } = useDraftBackup(draftForm, {
    accountId,
    hasRestoredDraft: !!restoredDraft,
  });

  /** 사진·메뉴·태그·추천 이유 중 하나라도 적었는지입니다. 다른 가게를 고를 때 지울지 물어볼지 정합니다. */
  const hasContent =
    photoForm.photos.length > 0 ||
    menuForm.menus.some(isMenuStarted) ||
    tasteForm.tags.length > 0 ||
    tasteForm.visitConditions.length > 0 ||
    !!storyForm.reason.trim();

  /**
   * 1단계에서 지금과 다른 가게를 고르면 2~4단계에 적은 내용을 비웁니다(앞 가게에 쓴 사진·메뉴가 새 가게에 따라붙지 않게).
   * 같은 가게를 다시 고르거나 단계 사이를 오갈 때는 그대로 둡니다. 적은 내용이 있으면 먼저 확인을 받습니다.
   */
  async function switchPlace(nextPlaceId: string, choose: () => boolean) {
    const current = placeForm.selectedPlace;
    const isOtherPlace = !!current && current.id !== nextPlaceId;
    if (isOtherPlace && hasContent) {
      const isConfirmed = await confirm({
        title: "다른 가게로 바꿀까요?",
        message: `‘${current.place_name}’에 적은 사진·메뉴·태그·추천 이유는 지워져요.`,
        confirmLabel: "바꿀게요",
        tone: "warning",
        icon: "swap",
      });
      if (!isConfirmed) return;
    }
    if (!choose() || !isOtherPlace) return;
    resetPhotos();
    resetMenus();
    resetTaste();
    resetStory();
  }

  function choosePlace(result: KakaoPlaceResult) {
    void switchPlace(result.id, () => placeForm.choosePlace(result));
  }

  function chooseQuickDraft(item: QuickPlaceDraft) {
    void switchPlace(item.providerPlaceId, () => {
      placeForm.chooseQuickDraft(item);
      return true;
    });
  }

  function validateStep(step: RecordStep): string {
    return recordStepError(step, {
      isEditing,
      isSelectedRecorded: placeForm.isSelectedRecorded,
      selectedPlace: placeForm.selectedPlace,
      address: placeForm.address,
      coordinates: placeForm.coordinates,
      hasSelectedLikedPlace: !!placeForm.selectedLikedPlace,
      isVisitConfirmed: placeForm.isVisitConfirmed,
      // 기록 사진이나 메뉴 사진을 아직 읽는 중이면 "사진을 준비하고 있어요"로 기다리게 합니다.
      isBusy: photoForm.isBusy || menuForm.isMenuPhotoBusy,
      photoCount: photoForm.photos.length,
      menus: menuForm.menus,
      headline: storyForm.headline,
    });
  }

  /** 모든 단계를 다시 검사하고 저장합니다. 실패하면 문제가 있는 단계를 돌려줍니다. */
  async function submit(): Promise<RecordSubmitResult> {
    const invalidStep = VALIDATED_STEPS.find((step) => validateStep(step));
    if (invalidStep) {
      setError(validateStep(invalidStep));
      return { isSaved: false, step: invalidStep };
    }
    const { selectedPlace, coordinates } = placeForm;
    if (!selectedPlace || !coordinates) return { isSaved: false, step: "place" };
    const newPlace = buildNewPlace({
      selectedPlace,
      coordinates,
      name: placeForm.name,
      address: placeForm.address,
      reason: storyForm.reason,
      menus: menuForm.menus,
      tags: tasteForm.tags,
      tasteTags: app.tasteTags,
      visitConditions: tasteForm.visitConditions,
      photos: photoForm.photos,
      visibility: storyForm.visibility,
    });
    newPlace.deviceLocation = placeForm.location;
    setIsSaving(true);
    setError("");
    setCanRetrySave(true);
    try {
      const saved = await app.actions.register(newPlace);
      discardDraft();
      return { isSaved: true, placeId: saved.id };
    } catch (cause) {
      if (isSessionExpiredError(cause)) {
        // 저장 버튼을 누른 시점의 입력을 보관하고, 재로그인 뒤 이 화면에서 복원합니다.
        persistDraft(true);
        setError("로그인 시간이 지나 다시 로그인하고 있어요. 입력한 내용은 로그인 뒤 이 화면에서 복원돼요.");
        return { isSaved: false };
      }
      setCanRetrySave(!(cause instanceof ApiError && (cause.status === 403 || cause.status === 409)));
      setError(errorMessage(cause, "맛집 기록을 저장하지 못했어요."));
      return { isSaved: false };
    } finally {
      setIsSaving(false);
    }
  }

  return {
    isEditing,
    steps,
    isDirty,
    discardDraft,
    draftNotice,
    dismissDraftNotice,
    error,
    setError,
    isSaving,
    canRetrySave,
    ...placeForm,
    ...photoForm,
    ...menuForm,
    ...tasteForm,
    ...storyForm,
    choosePlace,
    chooseQuickDraft,
    validateStep,
    submit,
  };
}

export type RecordForm = ReturnType<typeof useRecordForm>;
