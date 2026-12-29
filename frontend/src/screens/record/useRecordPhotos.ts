import { useState, type ChangeEvent } from "react";
import { useNotificationDialog } from "../../components/NotificationDialog";
import { loadPhoto } from "../../services/photos";
import type { RegisterDraftForm } from "../../services/registerDraft";
import type { Taster } from "../../models/place";
import { errorMessage } from "../../utils/errorMessage";
import { MAX_PHOTOS } from "./recordModel";

/**
 * 기록 사진 고르기·지우기·대표 사진 지정입니다. 첫 번째 사진이 대표 사진입니다.
 * 여러 장을 함께 골랐을 때 한 장이 용량·형식에 걸리거나 남은 자리보다 많아도 전부 버리지 않고, 되는 사진은 올리고 빠진 것만 알립니다.
 */
export function useRecordPhotos({
  draft,
  editRecord,
  setError,
}: {
  draft?: RegisterDraftForm;
  editRecord?: Taster;
  setError: (message: string) => void;
}) {
  const { confirm } = useNotificationDialog();
  // 사진 주소는 바뀌지 않는 고정 주소라 복원한 기존 사진도 받은 주소 그대로 씁니다.
  const [photos, setPhotos] = useState<string[]>(() => draft?.photos ?? editRecord?.photos ?? []);
  const [isBusy, setIsBusy] = useState(false);

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length) return;
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setError(`사진은 최대 ${MAX_PHOTOS}장까지 올릴 수 있어요.`);
      return;
    }
    // 남은 자리만큼만 앞에서부터 올립니다.
    const picked = files.slice(0, room);
    setIsBusy(true);
    try {
      const results = await Promise.allSettled(picked.map(loadPhoto));
      const images = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
      // 못 올린 이유(형식·용량)는 같은 문구를 한 번만 적습니다.
      const reasons = [
        ...new Set(
          results.flatMap((result) =>
            result.status === "rejected" ? [errorMessage(result.reason, "사진을 불러오지 못했어요.")] : [],
          ),
        ),
      ];
      const notes: string[] = [];
      if (images.length < picked.length) {
        notes.push(`${picked.length - images.length}장은 올리지 못했어요. ${reasons.join(" ")}`);
      }
      if (files.length > room) {
        notes.push(`사진은 최대 ${MAX_PHOTOS}장이라 ${files.length - room}장은 뺐어요.`);
      }
      if (images.length) setPhotos((current) => [...current, ...images]);
      setError(notes.join(" "));
    } finally {
      setIsBusy(false);
    }
  }

  async function removePhotoAt(index: number) {
    const isConfirmed = await confirm({
      title: "사진을 지울까요?",
      message: `${index + 1}번째 사진을 올릴 사진 목록에서 빼요.`,
      confirmLabel: "지울게요",
      tone: "danger",
    });
    if (!isConfirmed) return;
    setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index));
  }

  /** 고른 사진을 맨 앞으로 옮겨 대표 사진으로 씁니다. */
  function makeCoverPhoto(index: number) {
    setPhotos((current) =>
      index <= 0 || index >= current.length
        ? current
        : [current[index], ...current.filter((_, photoIndex) => photoIndex !== index)],
    );
  }

  /** 다른 가게를 고르면 올린 사진을 비웁니다(useRecordForm.choosePlace). */
  function resetPhotos() {
    setPhotos([]);
  }

  return { photos, isBusy, addPhotos, removePhotoAt, makeCoverPhoto, resetPhotos };
}
