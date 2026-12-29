import { useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { ALREADY_DELETED_NOTICE, visibilityChangedNotice } from "../../app/recordActions";
import { useNotificationDialog } from "../../components/NotificationDialog";
import { notifyMyPlaceChanged } from "../../app/myPlaceChanges";
import { changeRecordVisibility } from "../../services/places";
import { errorMessage } from "../../utils/errorMessage";

/**
 * 내 맛집 모음에서 내 기록 한 곳(applyChange) 또는 고른 여러 곳(applyMany)의 공개 범위를 바꿉니다(공개 추천 ↔ 나만 보기, 맛집 상세와 같은 말).
 * 공개 범위 칩은 한 번 누르면 바로 바뀌므로 무엇이 달라지는지 알리고 확인을 받습니다. 지우기 시트의 "나만 보기로 변경하기"처럼
 * 그 버튼이 이미 확인인 곳은 askFirst: false로 다시 묻지 않습니다(맛집 상세의 공개 범위 시트도 시트의 확인 버튼이 확인).
 * changed는 저장 직후 그 줄을 다시 받기 전까지 먼저 반영해 둘 공개 범위입니다(true = 공개). 바꾸면 그 한 곳만 알려(app/myPlaceChanges)
 * 열린 내 기록 목록의 그 줄·공개 범위 칩 수를 고칩니다.
 */
export function useRecordVisibilityChange() {
  const app = useAppData();
  const { confirm } = useNotificationDialog();
  const [isSaving, setIsSaving] = useState(false);
  const [changed, setChanged] = useState<Record<string, boolean>>({});

  /** 바꿨으면 true입니다. 확인창에서 취소했거나 실패하면 false입니다. */
  async function applyChange(
    placeId: string,
    shouldMakePublic: boolean,
    { askFirst = true }: { askFirst?: boolean } = {},
  ): Promise<boolean> {
    if (isSaving) return false;
    if (askFirst) {
      const isConfirmed = await confirm({
        title: shouldMakePublic ? "공개 추천으로 바꿀까요?" : "나만 보기로 바꿀까요?",
        message: shouldMakePublic
          ? app.myProfile?.hiddenByReports
            ? "지금은 신고 확인 중이라 다른 맛객에게 보이지 않고, 확인이 끝나면 발견과 피드에 보여요."
            : "남긴 사진·메뉴·태그 그대로 다른 맛객의 발견과 피드에 보여요."
          : "남긴 사진·메뉴·태그는 그대로 두고, 다른 맛객의 발견과 피드에서는 빠져요. 내 기록에는 그대로 남아요.",
        confirmLabel: shouldMakePublic ? "공개 추천으로" : "나만 보기로",
        tone: "info",
        icon: shouldMakePublic ? "globe" : "lock",
      });
      if (!isConfirmed) return false;
    }
    const visibility = shouldMakePublic ? "PUBLIC" : "PRIVATE";
    setIsSaving(true);
    try {
      const result = await changeRecordVisibility(app.accessToken, [placeId], visibility);
      notifyMyPlaceChanged(placeId);
      // 다른 기기에서 이미 지운 기록이면 바뀐 기록이 없습니다(recordActions.changeOwnRecordVisibility와 같은 안내).
      if (result.changed === 0) {
        app.actions.notify(ALREADY_DELETED_NOTICE);
        return false;
      }
      setChanged((current) => ({ ...current, [placeId]: shouldMakePublic }));
      app.actions.notify(visibilityChangedNotice(visibility, !!app.myProfile?.hiddenByReports));
      return true;
    } catch (cause) {
      app.actions.notify({
        kind: "error",
        title: "공개 범위를 바꾸지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  /**
   * 고른 여러 기록의 공개 범위를 한 번에 바꿉니다(내 기록 목록의 "여러 곳 고르기", 서버가 한 요청으로 바꿈). 확인을 받은 뒤 바꾸고,
   * 바꿨으면 true입니다. 이미 그 공개 범위인 기록은 서버가 그대로 둡니다.
   */
  async function applyMany(placeIds: string[], shouldMakePublic: boolean): Promise<boolean> {
    if (isSaving || !placeIds.length) return false;
    const isConfirmed = await confirm({
      title: shouldMakePublic
        ? `${placeIds.length}곳을 공개 추천으로 바꿀까요?`
        : `${placeIds.length}곳을 나만 보기로 바꿀까요?`,
      message: shouldMakePublic
        ? app.myProfile?.hiddenByReports
          ? "지금은 신고 확인 중이라 다른 맛객에게 보이지 않고, 확인이 끝나면 발견과 피드에 보여요."
          : "남긴 사진·메뉴·태그 그대로 다른 맛객의 발견과 피드에 보여요."
        : "남긴 사진·메뉴·태그는 그대로 두고, 다른 맛객의 발견과 피드에서는 빠져요. 내 기록에는 그대로 남아요.",
      confirmLabel: shouldMakePublic ? "공개 추천으로" : "나만 보기로",
      tone: "info",
      icon: shouldMakePublic ? "globe" : "lock",
    });
    if (!isConfirmed) return false;
    const visibility = shouldMakePublic ? "PUBLIC" : "PRIVATE";
    setIsSaving(true);
    try {
      await changeRecordVisibility(app.accessToken, placeIds, visibility);
      placeIds.forEach((placeId) => notifyMyPlaceChanged(placeId));
      setChanged((current) => ({
        ...current,
        ...Object.fromEntries(placeIds.map((placeId) => [placeId, shouldMakePublic])),
      }));
      app.actions.notify(visibilityChangedNotice(visibility, !!app.myProfile?.hiddenByReports));
      return true;
    } catch (cause) {
      app.actions.notify({
        kind: "error",
        title: "공개 범위를 바꾸지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  return { changed, isSaving, applyChange, applyMany };
}
