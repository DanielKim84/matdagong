import { useEffect, useMemo, useState } from "react";
import { getMyMarks, type MyMarks } from "../services/places";
import { MY_PLACES_LOAD_FAILED_TITLE } from "../models/myPlace";
import { errorMessage } from "../utils/errorMessage";
import { RETRY_LATER_MESSAGE, type AppNotice } from "./AppData";
import { useMyPlaceChanged, type MarkPatch } from "./myPlaceChanges";

const NO_MARKS: MyMarks = { liked: [], visited: [], disliked: [], recorded: [] };

/**
 * 화면 표시용 내 장소 ID 묶음(하트 · 다녀온 곳 · 별로였던 곳 · 내 기록이 있는 곳)입니다(서버 MyPlaceService.marks, 2026-12-22 점검 7번).
 * 로그인할 때 한 번 받고, 그 뒤에는 활동이 알려 주는 바뀐 표시(app/myPlaceChanges의 marks)만 고칩니다. 그동안처럼 화면에 들어올
 * 때·활동마다 내 기록·하트·다녀온 곳·별로였던 곳·최근 본 곳을 모두 다시 받지 않습니다. 장소 내용(목록)은 화면마다 나눠 받고 받기
 * 실패도 그 화면이 다시 불러오기로 보여 줍니다(hooks/useMyPlaceList). 이 ID 묶음을 못 받으면 안내창을 한 번 띄우고, 하트·별로였어요는
 * 서버가 다시 확인합니다(PlaceLikeService).
 */
export function useMyPlaces({ accessToken, notify }: { accessToken: string; notify: (notice: AppNotice) => void }) {
  const [marks, setMarks] = useState<MyMarks>(NO_MARKS);

  useEffect(() => {
    let active = true;
    getMyMarks(accessToken)
      .then((next) => {
        if (active) setMarks(next);
      })
      .catch((cause: unknown) => {
        if (active)
          notify({
            kind: "error",
            title: MY_PLACES_LOAD_FAILED_TITLE,
            message: errorMessage(cause, RETRY_LATER_MESSAGE),
          });
      });
    return () => {
      active = false;
    };
  }, [accessToken, notify]);

  // 활동이 알려 준 바뀐 표시만 고칩니다(하트·별로였어요·기록·빠른 저장·다녀온 곳에서 빼기).
  useMyPlaceChanged(({ placeId, marks: patch }) => setMarks((current) => applyPatch(current, placeId, patch)));

  // 가게에 들른 근거: 다녀온 곳(빠른 저장·기록이 늘 함께 남김)과 별로였던 곳입니다.
  // 장소 모듈 PlaceLikeService.requireVisitProof가 같은 두 목록으로 다시 확인합니다.
  const visitProofPlaceIds = useMemo(
    () => [...new Set([...marks.visited, ...marks.disliked])],
    [marks.visited, marks.disliked],
  );

  return {
    likedPlaceIds: marks.liked,
    visitedPlaceIds: marks.visited,
    dislikedPlaceIds: marks.disliked,
    recordedPlaceIds: marks.recorded,
    visitProofPlaceIds,
  };
}

function applyPatch(current: MyMarks, placeId: string, patch: MarkPatch): MyMarks {
  const next = { ...current };
  (Object.keys(patch) as (keyof MarkPatch)[]).forEach((kind) => {
    const ids = current[kind].filter((id) => id !== placeId);
    next[kind] = patch[kind] ? [placeId, ...ids] : ids;
  });
  return next;
}
