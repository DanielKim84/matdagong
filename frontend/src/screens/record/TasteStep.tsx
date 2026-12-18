import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import { HashMark } from "../../components/HashTag";
import TasteTagPicker from "../../components/TasteTagPicker";
import { useAppData } from "../../app/AppData";
import { groupsForFoodKind, sortGroupsByCatalog, tagLimitOf } from "../../models/tasteTags";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

/**
 * 3단계 · 태그와 이용 정보(보드 11-03, 모두 선택 입력): 가게 종류(음식점·카페, 가게 분류로 정함)의 분류마다 분류 색 원 아이콘 ·
 * "음식 종류 2 / 5" 제목과 # 칩을 펼치고(TasteTagPicker inline, 가입·프로필 편집과 같은 칩), 맨 아래 "매장 이용 1 / 5" 칩입니다. 분류 사이는 가는 선으로 나눕니다.
 * 분류마다 고를 수 있는 수는 관리자가 정한 기록 한도(recordMax)이고, 장소 모듈이 저장할 때 같은 값으로 다시 막습니다.
 * 매장 이용 칩은 태그 사전의 매장 이용 태그를 사전 순서대로 묶음 없이 한 줄로 늘어놓고(보드 11-03), 하나만 고르기 짝(주차 편리·주차 어려움 등)은
 * 안에서 하나만 고릅니다(useRecordTaste).
 */
export default function TasteStep({ form }: { form: RecordForm }) {
  const { tagLimits } = useAppData();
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
      </section>
    </section>
  );
}
