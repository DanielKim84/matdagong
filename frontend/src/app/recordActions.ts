import type { Dispatch, SetStateAction } from "react";
import { createPlaceRegisteredNotification } from "../services/community";
import {
  MY_ACTIVITY_CHANGED_EVENT,
  changeRecordVisibility,
  savePlaceRecord,
  deleteMyPlaceRecord,
  getPlace,
} from "../services/places";
import { ApiError } from "../services/http";
import type { UserNotification } from "../models/community";
import type { NewPlace, Place, RecordVisibility, Screen } from "../models/place";
import { errorMessage } from "../utils/errorMessage";
import { RETRY_LATER_MESSAGE, type AppNotice } from "./AppData";
import { go } from "./navigation";

type Context = {
  accessToken: string;
  route: { screen: Screen; id: string };
  /** 신고로 가려진 맛객인지(내 프로필 hiddenByReports). 공개로 바꿀 때 안내를 맞춥니다. */
  isHiddenByReports: boolean;
  notify: (notice: AppNotice) => void;
  addNotification: (notification: UserNotification) => void;
  refreshTasters: () => void;
  retryPlaces: () => void;
  setPlaces: Dispatch<SetStateAction<Place[]>>;
  setDetail: Dispatch<SetStateAction<Place | null>>;
  setMyPlaceRecords: Dispatch<SetStateAction<Place[]>>;
  setLikedPlaceIds: Dispatch<SetStateAction<string[]>>;
  setDislikedPlaceIds: Dispatch<SetStateAction<string[]>>;
};

/**
 * 공개 범위를 바꾼 뒤의 완료 안내입니다. 맛집 상세(changeOwnRecordVisibility)와 내 기록 모음(useRecordVisibilityChange)이 같은
 * 말(공개 추천 · 나만 보기, 보드 10-03)로 알리도록 한곳에 둡니다(2026-12-11 사용자 결정).
 * 신고로 가려진 동안에는 공개로 바꿔도 다른 맛객에게 보이지 않으므로(서버 HiddenTasters) 그렇게 알립니다.
 */
export function visibilityChangedNotice(visibility: RecordVisibility, isHiddenByReports: boolean): AppNotice {
  if (visibility === "PRIVATE")
    return {
      kind: "success",
      title: "나만 보기로 바꿨어요",
      message: "남긴 사진·메뉴·태그는 그대로 두고, 이제 나에게만 보여요.",
    };
  return {
    kind: "success",
    title: "공개 추천으로 바꿨어요",
    message: isHiddenByReports
      ? "지금은 신고 확인 중이라 다른 맛객에게 보이지 않아요. 확인이 끝나면 발견과 피드에 보여요."
      : "남긴 사진·메뉴·태그 그대로 다른 맛객의 발견과 피드에 보여요.",
  };
}

/** 다른 기기에서 이미 지운 기록을 바꾸거나 지우려 했을 때의 안내입니다(상세와 내 기록 모음이 같이 씀). */
export const ALREADY_DELETED_NOTICE: AppNotice = {
  kind: "info",
  title: "이미 지워진 기록이에요",
  message: "다른 곳에서 지운 기록이라 화면을 새로 맞췄어요.",
};

/** 내 기록 저장·공개 범위 바꾸기·기록 지우기 동작입니다. App이 그릴 때마다 현재 상태로 만듭니다. */
export function recordActions(context: Context) {
  const { accessToken, route, notify } = context;

  /**
   * 기록을 저장하고 저장된 장소를 돌려줍니다. 새 기록은 상세로 옮기지 않고 호출한 화면이 완료 화면을 그리며, 수정은 상세로 옮깁니다.
   * 하트한 곳이면 기록하기 화면이 직접 다녀왔는지 먼저 확인합니다(recordValidation).
   * 저장 실패는 알리지 않고 그대로 던집니다. 부르는 기록 폼(useRecordForm)이 위쪽 오류 상자와 재시도로 알립니다(보드 18-02).
   */
  async function register(place: NewPlace): Promise<Place> {
    // 등록 화면 주소에 기록 ID가 있으면(#register/<id>) 기존 기록 수정입니다.
    const isEditing = route.screen === "register" && !!route.id;
    const created = await savePlaceRecord(accessToken, place, isEditing);
    // 새 기록 알림은 저장 완료를 늦추지 않도록 기다리지 않고 만들고, 실패했을 때만 따로 알립니다(수정은 알림을 만들지 않음).
    if (!isEditing) {
      createPlaceRegisteredNotification(accessToken, created.id).then(context.addNotification, () =>
        notify({
          kind: "error",
          title: "맛집은 등록했지만 알림 저장에 실패했어요",
          message: "맛집 기록은 저장됐어요. 알림함에는 다시 표시되지 않을 수 있어요.",
        }),
      );
    }
    context.setMyPlaceRecords((current) => [created, ...current.filter((item) => item.id !== created.id)]);
    // 내 기록이 있는 곳은 하트·별로였던 곳으로 두지 않아 서버가 둘 다 지웠습니다. 같은 맛집 맛객과의 신뢰도 달라집니다.
    context.setLikedPlaceIds((current) => current.filter((item) => item !== created.id));
    context.setDislikedPlaceIds((current) => current.filter((item) => item !== created.id));
    context.refreshTasters();
    if (place.visibility === "public")
      context.setPlaces((current) => [created, ...current.filter((item) => item.id !== created.id)]);
    context.setDetail(created);
    if (isEditing) {
      context.retryPlaces();
      // 수정을 마친 상세에서 뒤로 가면 기록 폼 대신 지도로 돌아가도록 경로를 정리합니다.
      go("map", "", true);
      go("place", created.id);
      notify({ kind: "success", title: "맛집 내용을 수정했어요", message: "변경한 내용을 저장했어요." });
    }
    return created;
  }

  /**
   * 공개 범위 바꾸기·지우기 뒤 상세를 다시 받고, 내 기록·하트·다녀온 곳·지도 목록·맛객 신뢰 %는 내 활동 알림
   * (MY_ACTIVITY_CHANGED_EVENT → useMyPlaces.refreshMySummary, 지금 검색어 그대로)으로 한 번에 다시 받습니다.
   * 변경은 서버에서 이미 끝났으므로 조회가 잠시 실패해도 던지지 않습니다(완료 안내는 그대로 띄움).
   */
  async function reloadAfterRecordChange(placeId: string) {
    window.dispatchEvent(new Event(MY_ACTIVITY_CHANGED_EVENT));
    try {
      const refreshed = await getPlace(accessToken, placeId);
      // 그사이 다른 맛집 상세로 옮겼으면 그 맛집의 상세 응답을 덮지 않습니다.
      context.setDetail((current) => (current && current.id !== placeId ? current : refreshed));
    } catch {
      // 다음 새로고침에 맞춰집니다.
    }
  }

  /** 다른 기기에서 이미 지운 기록이면 화면을 서버에 맞추고 알립니다. */
  async function notifyAlreadyDeleted(placeId: string) {
    await reloadAfterRecordChange(placeId);
    notify(ALREADY_DELETED_NOTICE);
  }

  /** 내 기록의 공개 범위만 바꿉니다(공개 추천 ↔ 나만 보기). 사진·메뉴·태그·추천 이유는 그대로 남습니다. */
  async function changeOwnRecordVisibility(place: Place, visibility: RecordVisibility) {
    try {
      const { changed } = await changeRecordVisibility(accessToken, [place.id], visibility);
      if (changed === 0) {
        await notifyAlreadyDeleted(place.id);
        return;
      }
      await reloadAfterRecordChange(place.id);
      notify(visibilityChangedNotice(visibility, context.isHiddenByReports));
    } catch (cause) {
      notify({
        kind: "error",
        title: "공개 범위를 바꾸지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
    }
  }

  /** 이 장소의 내 기록을 지우고 목록·상세를 다시 받습니다(확인은 부르는 화면이 먼저 받음). */
  async function deleteOwnRecord(place: Place) {
    try {
      await deleteMyPlaceRecord(accessToken, place.id);
    } catch (cause) {
      // 서버는 지울 내 기록이 없으면 404입니다(PlaceRecordController.delete).
      if (cause instanceof ApiError && cause.status === 404) {
        await notifyAlreadyDeleted(place.id);
        return;
      }
      notify({ kind: "error", title: "기록을 지우지 못했어요", message: errorMessage(cause, RETRY_LATER_MESSAGE) });
      return;
    }
    await reloadAfterRecordChange(place.id);
    notify({ kind: "success", title: "기록을 지웠어요", message: "남긴 사진·메뉴·태그도 함께 지웠어요." });
  }

  return { register, changeOwnRecordVisibility, deleteOwnRecord };
}
