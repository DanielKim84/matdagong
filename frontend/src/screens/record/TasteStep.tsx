import { useState } from "react";
import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import { HashMark } from "../../components/HashTag";
import TasteTagPicker from "../../components/TasteTagPicker";
import { useAppData } from "../../app/AppData";
import { groupsForFoodKind, sortGroupsByCatalog, tagLimitOf } from "../../models/tasteTags";
import TasteTagRequestScreen, { type TagRequestKind } from "../TasteTagRequestScreen";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

/**
 * 3단계 · 태그와 이용 정보(보드 11-03, 모두 선택 입력): 가게 종류(음식점·카페, 가게 분류로 정함)의 분류마다 분류 색 원 아이콘 ·
 * "음식 종류 2 / 5" 제목과 # 칩을 펼치고(TasteTagPicker inline, 가입·프로필 편집과 같은 칩), 맨 아래 "매장 이용 1 / 5" 칩입니다. 분류 사이는 가는 선으로 나눕니다.
 * 분류마다 고를 수 있는 수는 관리자가 정한 기록 한도(recordMax)이고, 장소 모듈이 저장할 때 같은 값으로 다시 막습니다.
 * 매장 이용 칩은 태그 사전의 매장 이용 태그를 사전 순서대로 묶음 없이 한 줄로 늘어놓고(보드 11-03), 하나만 고르기 짝(주차 편리·주차 어려움 등)은
 * 안에서 하나만 고릅니다(useRecordTaste). 태그 묶음 끝과 매장 이용 칩 끝에는 "태그 제안하기"·"정보 제안하기" 알약을 둡니다(보드에는
 * 없지만 기록하다가 찾는 태그가 없을 때 바로 제안하도록, 2026-12-28: 보드 적용 때 빠진 입구를 되살림).
 */
export default function TasteStep({ form }: { form: RecordForm }) {
  const { tagLimits, actions } = useAppData();
  // 찾는 태그·매장 이용 조건이 없을 때 여는 제안 화면(프로필 편집과 같은 TasteTagRequestScreen). 기록 화면 위에 덮여 열리므로 쓰던 내용은 그대로입니다.
  const [requestKind, setRequestKind] = useState<TagRequestKind | null>(null);
  const visitCount = form.visitConditions.length;
  const visitLimit = tagLimitOf(tagLimits, "VISIT", "record");
  const isVisitFull = visitCount >= visitLimit;
  return (
    <section className="r-record-step" aria-label="취향 태그와 매장 이용 정보">
      <RecordStepTitle lead="맛과 상황, 매장 정보를 선택해 주세요.">3 · 태그와 이용 정보</RecordStepTitle>

      {form.visibleTasteTags.length ? (
        <TasteTagPicker
          options={form.visibleTasteTags}
          value={form.tags}
          onChange={form.setTags}
          groups={sortGroupsByCatalog(groupsForFoodKind(form.foodKind), tagLimits)}
          limitOf={(group) => tagLimitOf(tagLimits, group, "record")}
          inline
          hasIcon
        />
      ) : (
        <p className="r-record-help" role="status">
          이 가게에 고를 수 있는 태그가 아직 없어요. 태그 없이도 기록할 수 있어요.
        </p>
      )}

      <button type="button" className="r-record-suggest" onClick={() => setRequestKind("TAG")}>
        찾는 태그가 없나요? 태그 제안하기
      </button>

      <section className="r-record-visit" aria-label="매장 이용">
        <h3 className="r-taste-picker__inline-title">
          <GroupIcon look={tagGroupLook("VISIT")} />
          매장 이용
          <span>
            <em>{visitCount}</em> / {visitLimit}
          </span>
        </h3>
        <div className="r-chips r-chips--wrap">
          {form.visitTags.map((condition) => {
            const isOn = form.visitConditions.includes(condition);
            return (
              <button
                type="button"
                key={condition}
                className={`r-chip r-taste-picker__chip ${isOn ? "is-on" : ""}`}
                aria-pressed={isOn}
                disabled={!isOn && isVisitFull}
                onClick={() => form.toggleVisitCondition(condition)}
              >
                <HashMark />
                {condition}
              </button>
            );
          })}
        </div>
        <button type="button" className="r-record-suggest" onClick={() => setRequestKind("PLACE_INFO")}>
          필요한 정보가 없나요? 정보 제안하기
        </button>
      </section>
      {requestKind && (
        <TasteTagRequestScreen
          kind={requestKind}
          onClose={() => setRequestKind(null)}
          onRequest={actions.requestTag}
          onLoad={actions.loadTagRequests}
        />
      )}
    </section>
  );
}
