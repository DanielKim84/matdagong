import { useState } from "react";
import type { RegisterDraftForm } from "../../services/registerDraft";
import type { NewPlace, Taster } from "../../models/place";
import { joinReason, splitReason } from "../../models/recordReason";

/** 새 기록을 열었을 때 먼저 골라 두는 공개 범위입니다. */
const NEW_RECORD_VISIBILITY: NewPlace["visibility"] = "PUBLIC";

/** 한 줄 추천·자세한 이야기(저장할 때 한 필드로 합침)와 공개 범위입니다. */
export function useRecordStory({ draft, editRecord }: { draft?: RegisterDraftForm; editRecord?: Taster }) {
  const [initialReason] = useState(() => splitReason(draft ? draft.reason : (editRecord?.note ?? "")));
  const [headline, setHeadlineValue] = useState(initialReason.headline);
  const [detail, setDetail] = useState(initialReason.detail);
  // 새 기록은 공개가 기본입니다(2026-12-29 사용자 결정: 맛객의 기록을 보는 서비스라 그냥 넘겨도 발견·피드에 실리게).
  // 고쳐 쓰기와 되살린 임시 글은 전에 고른 값을 그대로 둡니다. 저장 전 5단계 확인 화면의 공개 범위 알약으로 한 번 더 보입니다.
  const [visibility, setVisibility] = useState<NewPlace["visibility"]>(() =>
    draft ? draft.visibility : (editRecord?.visibility ?? NEW_RECORD_VISIBILITY),
  );

  function setHeadline(value: string) {
    // 한 줄 추천에는 줄바꿈을 넣지 않습니다(저장할 때 첫 줄로 구분하기 때문).
    setHeadlineValue(value.replace(/\n/g, " "));
  }

  /** 다른 가게를 고르면 추천 이유를 비우고 공개 범위를 새 기록 기본값(공개)으로 되돌립니다(useRecordForm.choosePlace). */
  function resetStory() {
    setHeadlineValue("");
    setDetail("");
    setVisibility(NEW_RECORD_VISIBILITY);
  }

  return {
    resetStory,
    headline,
    setHeadline,
    detail,
    setDetail,
    reason: joinReason(headline, detail),
    visibility,
    setVisibility,
  };
}
