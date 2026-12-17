import { useEffect, useRef, useState } from "react";
import { useAppData } from "../../app/AppData";
import type { RegisterDraftForm } from "../../services/registerDraft";
import type { Place, Taster } from "../../models/place";
import { filterTagsForFoodKind, groupsForFoodKind, type FoodKind } from "../../models/tasteTags";
import { initialFoodKind } from "./recordModel";

/**
 * 가게 종류(음식점·카페, 가게 분류로만 정함), 취향 태그, 매장 이용 정보 고르기입니다. 지금 사전·목록에 없는 이름은 처음부터 뺍니다.
 */
export function useRecordTaste({
  draft,
  editPlace,
  editRecord,
  placeCategory,
}: {
  draft?: RegisterDraftForm;
  editPlace?: Place;
  editRecord?: Taster;
  /** 1단계에서 고른 카카오 가게의 분류. 가게 종류(음식점·카페)를 이 분류로 정합니다(보드 11-03은 종류 고르기를 두지 않음). */
  placeCategory?: string;
}) {
  const { tasteTags } = useAppData();
  // 가게 종류는 고른 가게(보관한 입력이면 복원한 가게)의 분류로 늘 다시 정하므로 입력 보관에 따로 남기지 않습니다.
  const foodKind: FoodKind = initialFoodKind(placeCategory ?? editPlace?.category);
  // 보관해 둔 입력·수정할 기록에 지금 가게 종류·사전에 없는 태그 이름이 있으면 고른 태그에서 뺍니다.
  // 새로고침 직후처럼 태그 사전을 아직 못 받았으면 거를 기준이 없으므로 그대로 둡니다(거르면 수정하는 기록의 태그가 모두 사라짐).
  const [tags, setTags] = useState<string[]>(() => {
    const saved = draft ? draft.tags : (editRecord?.tags ?? []);
    return tasteTags.length ? filterTagsForFoodKind(saved, foodKind, tasteTags) : saved;
  });
  // 매장 이용도 태그 사전의 매장 이용 태그만 남깁니다. 사전을 아직 못 받았으면 위 태그처럼 그대로 둡니다(서버가 저장할 때 다시 확인).
  const [visitConditions, setVisitConditions] = useState<string[]>(() => {
    const saved = draft ? draft.visitConditions : (editRecord?.visitConditions ?? []);
    return tasteTags.length
      ? saved.filter((name) => tasteTags.some((tag) => tag.tagGroup === "VISIT" && tag.name === name))
      : saved;
  });
  // 기록하기 매장 이용 칩: 사전 순서대로, 관리자가 숨긴 태그는 이미 고른 것만 보입니다(TasteTagPicker와 같은 기준).
  const visitTags = tasteTags
    .filter((tag) => tag.tagGroup === "VISIT" && (!tag.hidden || visitConditions.includes(tag.name)))
    .map((tag) => tag.name);

  const visibleTasteTags = tasteTags.filter((item) => groupsForFoodKind(foodKind).includes(item.tagGroup));
  // 가게를 바꿔 가게 종류가 달라지면 보이지 않게 된 분류의 태그는 고른 목록에서도 뺍니다. 처음 그릴 때(태그 사전을 아직 못 받았을 수 있음)는
  // 건드리지 않아야 수정하는 기록의 태그가 사라지지 않습니다.
  const previousFoodKind = useRef(foodKind);
  useEffect(() => {
    if (previousFoodKind.current === foodKind) return;
    previousFoodKind.current = foodKind;
    setTags((current) => filterTagsForFoodKind(current, foodKind, tasteTags));
  }, [foodKind]);

  /** 하나만 고르기 짝(TasteTag.pickOneKey가 같은 태그)을 이미 골랐으면 그것을 빼고 새로 고른 것을 남깁니다(장소 모듈도 같은 규칙으로 확인). */
  function toggleVisitCondition(condition: string) {
    const pickOneKey = tasteTags.find((tag) => tag.tagGroup === "VISIT" && tag.name === condition)?.pickOneKey;
    setVisitConditions((current) => {
      if (current.includes(condition)) return current.filter((item) => item !== condition);
      const withoutSiblingChoice = pickOneKey
        ? current.filter(
            (item) =>
              !tasteTags.some((tag) => tag.name === item && tag.tagGroup === "VISIT" && tag.pickOneKey === pickOneKey),
          )
        : current;
      return [...withoutSiblingChoice, condition];
    });
  }

  /** 다른 가게를 고르면 고른 태그와 매장 이용 정보를 비웁니다(useRecordForm.choosePlace). */
  function resetTaste() {
    setTags([]);
    setVisitConditions([]);
  }

  return { foodKind, tags, setTags, visibleTasteTags, visitTags, visitConditions, toggleVisitCondition, resetTaste };
}
