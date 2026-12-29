import { useEffect, useState } from "react";
import { back, go } from "../../app/navigation";
import Icon from "../../components/Icon";
import { useNotificationDialog } from "../../components/NotificationDialog";
import Sheet from "../../components/Sheet";
import StepProgress from "../../components/StepProgress";
import { useBackGuard } from "../../hooks/useBackGuard";
import type { Place } from "../../models/place";
import MediaStep from "./MediaStep";
import PlaceStep from "./PlaceStep";
import type { RecordDoneInfo } from "./RecordDone";
import { recordPlaceMeta, type RecordStep } from "./recordModel";
import ReviewStep from "./ReviewStep";
import StoryStep from "./StoryStep";
import TasteStep from "./TasteStep";
import { useRecordForm } from "./useRecordForm";

// 보드 11처럼 짧게 "다음", 마지막 쓰기 단계만 확인으로 넘어간다고 알립니다.
// 단계마다 같은 "다음"입니다. 보드 11-04의 "기음 · 확인"은 시안 글자 오류라 따르지 않습니다(다음 화면 제목이 "최종 확인").
const NEXT_LABELS: Record<RecordStep, string> = {
  place: "다음",
  media: "다음",
  taste: "다음",
  story: "다음",
  review: "",
};

/**
 * 장소 → 사진·메뉴 → 취향 태그·매장 이용 → 추천 이유·공개 범위 → 확인 순서로 한 단계씩 기록합니다(보드 11·12-01).
 * 기록 수정(보드 12-03)은 한 화면(ReviewStep의 수정 모양)에서 시작하고, 항목을 누르면 그 단계에서 고친 뒤 "완료"로 돌아옵니다.
 * 2~4단계에는 맨 위에 가게 줄(핀 · 이름 · "분류 · 동네")을 둡니다.
 * 위쪽은 쓰는 단계에서 "기록 작성"과 번호 단계, 확인·수정 화면에서는 "최종 확인"·"기록 수정" 제목만 둡니다.
 */
export default function RecordFlow({
  editPlace,
  onSaved,
}: {
  editPlace?: Place;
  onSaved: (info: RecordDoneInfo) => void;
}) {
  const { confirm } = useNotificationDialog();
  const form = useRecordForm({ editPlace });
  const { steps } = form;
  const reviewIndex = steps.indexOf("review");
  const [index, setIndex] = useState(() => (form.isEditing ? reviewIndex : 0));
  const step = steps[Math.min(index, steps.length - 1)];
  const isFirst = index === 0;
  const isLast = step === "review";
  // 수정은 확인 화면이 첫 화면이고, 각 단계는 고치고 돌아오는 곳입니다.
  const isEditHome = form.isEditing && isLast;
  // 저장을 눌렀다가 실패해 같은 화면에 남았는지(실패 상자를 보여 줌, 재시도 버튼은 form.canRetrySave일 때만)
  const [hasSaveFailed, setHasSaveFailed] = useState(false);

  // 맛집 상세·빠른 기록이 가게를 정해 넘겼으면 사진·메뉴 단계부터 시작합니다.
  useEffect(() => {
    if (form.shouldSkipPlaceStep && steps[0] === "place") setIndex(1);
  }, [form.shouldSkipPlaceStep, steps]);
  // 방문 확인에서 '다른 장소 고르기'로 가게를 비우면 장소 단계로 돌아갑니다.
  const hasSelectedPlace = !!form.selectedPlace;
  useEffect(() => {
    if (!hasSelectedPlace && steps[0] === "place") setIndex(0);
  }, [hasSelectedPlace, steps]);

  function moveTo(nextIndex: number, shouldKeepError = false) {
    setIndex(Math.max(0, Math.min(nextIndex, steps.length - 1)));
    setHasSaveFailed(false);
    if (!shouldKeepError) form.setError("");
    window.scrollTo(0, 0);
  }

  function goToStep(target: RecordStep) {
    const targetIndex = steps.indexOf(target);
    if (targetIndex >= 0) moveTo(targetIndex);
  }

  async function next() {
    const message = form.validateStep(step);
    if (message) {
      form.setError(message);
      return;
    }
    // 새 기록은 1단계를 넘길 때 오늘 직접 다녀왔는지 한 번 묻습니다(빠른 저장과 같은 확인 창, 2026-12-02).
    // 가볼 곳을 고를 때 시트로 이미 확인했거나 빠른 저장한 곳(이미 다녀온 곳)에서 이어 쓰면 다시 묻지 않습니다.
    if (step === "place" && !form.isEditing && !form.isVisitConfirmed && form.selectedPlace) {
      const isVisited = await confirm({
        title: "오늘 이 가게에 다녀오셨나요?",
        message: `'${form.selectedPlace.place_name}'에 직접 다녀온 경우에만 기록을 남겨 주세요.`,
        confirmLabel: "다녀왔어요",
        tone: "info",
        icon: "paw",
      });
      if (!isVisited) return;
      form.confirmVisit();
    }
    moveTo(form.isEditing ? reviewIndex : index + 1);
  }

  function goBack() {
    if (isEditHome || (!form.isEditing && isFirst)) void close();
    else moveTo(form.isEditing ? reviewIndex : index - 1);
  }

  async function close() {
    if (
      form.isDirty &&
      !(await confirm({
        title: form.isEditing ? "수정을 그만둘까요?" : "기록을 그만둘까요?",
        message: "지금까지 입력한 내용은 저장되지 않아요.",
        confirmLabel: "그만둘게요",
        tone: "warning",
        icon: "close",
      }))
    )
      return;
    // 받이 칸(useBackGuard)을 먼저 걷어낸 뒤 앞 화면으로 갑니다. 스스로 그만둔 입력은 보관하지 않습니다.
    form.discardDraft();
    leave(() => back(form.isEditing ? "my" : "home"));
  }

  // 휴대폰·브라우저 뒤로가기도 화면의 뒤로 버튼과 같은 길을 갑니다(앞 단계로, 첫 단계에서는 "그만둘까요?" 확인. 2026-12-29 사용자 결정).
  const leave = useBackGuard(goBack);

  const placeMeta = recordPlaceMeta(form.selectedPlace?.category_name, form.address, form.selectedPlace?.address_name);

  async function save() {
    const info = {
      name: form.name,
      meta: placeMeta,
      photo: form.photos[0],
      visibility: form.visibility,
    };
    const result = await form.submit();
    if (result.isSaved) {
      if (!form.isEditing) onSaved({ ...info, placeId: result.placeId });
      else {
        const placeId = result.placeId;
        // 수정을 마친 상세에서 뒤로 가면 기록 폼 대신 지도로 돌아가도록, 받이 칸을 걷어낸 뒤 이 화면 자리를 지도로 바꾸고 상세로 갑니다.
        leave(() => {
          go("map", "", true);
          go("place", placeId);
        });
      }
      return;
    }
    if (result.step) {
      const target = steps.indexOf(result.step);
      if (target >= 0) moveTo(target, true);
      return;
    }
    setHasSaveFailed(true);
    // 실패 안내(보드 18-02)는 화면 위쪽에 있으므로, 아래 저장 버튼을 누른 자리에서 안내가 보이게 위로 올립니다.
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="r-screen r-record">
      <header className="r-record-head">
        {isLast || form.isEditing ? (
          <div className="r-topbar r-topbar--center">
            <button
              type="button"
              className="r-icon-button"
              onClick={goBack}
              aria-label={isEditHome ? "수정 그만두기" : "이전 단계"}
            >
              <Icon name="back" />
            </button>
            <h1>{form.isEditing ? "기록 수정" : "최종 확인"}</h1>
            <span className="r-topbar__spacer" aria-hidden="true" />
          </div>
        ) : (
          <StepProgress
            className="r-record-head__progress"
            step={index + 1}
            total={steps.length}
            label="기록 진행"
            title="기록 작성"
            onBack={goBack}
            backLabel={isFirst ? "기록 그만두기" : "이전 단계"}
          />
        )}
      </header>

      <div className="r-record-body">
        {form.draftNotice && (
          <div className="r-record-notice" role="status">
            <Icon name="check" />
            <span>{form.draftNotice}</span>
            <button type="button" onClick={form.dismissDraftNotice}>
              확인
            </button>
          </div>
        )}

        {/* 저장 실패(보드 18-02)는 보드처럼 위쪽에 두고 입력을 그대로 둔 채 재시도할 수 있게 합니다.
            403·409처럼 다시 보내도 같은 실패(form.canRetrySave가 false)는 재시도 없이 서버 문구만 보여 줍니다. */}
        {form.error && hasSaveFailed && (
          <div className="r-error-box r-record-failure" role="alert">
            <Icon name="alert" />
            <span>
              <b>{form.error}</b>
              {form.canRetrySave && <small>입력한 내용은 그대로 남아 있어요.</small>}
            </span>
            {form.canRetrySave && (
              <button type="button" disabled={form.isSaving} onClick={() => void save()}>
                다시 저장
              </button>
            )}
          </div>
        )}

        {/* 2~4단계(수정 중 각 단계 포함)에는 어느 가게를 쓰는 중인지 한 줄로 보여 줍니다. 보여 주기만 하고, 가게는 1단계에서 바꿉니다
            (보드에는 없지만 쓰다가 돌아왔을 때 어느 가게인지 알 수 있게, 2026-12-28: 보드 적용 때 빠진 줄을 되살림). */}
        {step !== "place" && !isLast && form.name && (
          <p className="r-record-place-line">
            <Icon name="pin" />
            <b>{form.name}</b>
            {placeMeta && <span>{placeMeta}</span>}
          </p>
        )}

        {step === "place" && <PlaceStep form={form} />}
        {step === "media" && <MediaStep form={form} />}
        {step === "taste" && <TasteStep form={form} />}
        {step === "story" && <StoryStep form={form} />}
        {step === "review" && <ReviewStep form={form} onEdit={goToStep} />}
      </div>

      <div className="r-action-bar r-record-actions">
        {/* 단계 검사 안내("메뉴 이름을 적어 주세요" 등)는 방금 누른 버튼 바로 위에 둡니다. 위쪽에 두면 아래로 내려 쓰던 중에는
            보이지 않아 버튼이 안 눌리는 것처럼 보였기 때문입니다(2026-11-30). */}
        {form.error && !hasSaveFailed && (
          <p className="r-error-box r-record-actions__error" role="alert">
            <Icon name="alert" />
            {form.error}
          </p>
        )}
        {isLast ? (
          <button
            type="button"
            className="r-button r-button--primary r-button--block"
            disabled={form.isBusy || form.isMenuPhotoBusy || form.isSaving}
            onClick={() => void save()}
          >
            {form.isSaving ? "저장하는 중…" : form.isEditing ? "수정 저장" : "저장하기"}
          </button>
        ) : (
          <button
            type="button"
            className="r-button r-button--primary r-button--block"
            disabled={form.isBusy || form.isMenuPhotoBusy}
            onClick={() => void next()}
          >
            {form.isEditing ? "완료" : NEXT_LABELS[step]}
          </button>
        )}
      </div>

      {form.isVisitPromptOpen && form.selectedPlace && (
        <Sheet title="가볼 곳에 저장한 가게예요" onClose={form.cancelLikedPlaceRegistration} className="r-record-sheet">
          <p className="r-record-sheet__lead">
            ‘{form.selectedPlace.place_name}’은 하트로 저장했지만 아직 직접 방문한 기록은 없어요. 실제로 방문한 경우에만
            맛집 기록을 남길 수 있어요. 방문하셨나요?
          </p>
          <div className="r-record-sheet__actions">
            <button type="button" className="r-button r-button--secondary" onClick={form.cancelLikedPlaceRegistration}>
              다른 장소 고르기
            </button>
            <button type="button" className="r-button r-button--primary" onClick={form.confirmVisit}>
              직접 방문했어요
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
