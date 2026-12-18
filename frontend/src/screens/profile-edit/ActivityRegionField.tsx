import type { RegionData } from "../../models/region";
import {
  districtFromLabel,
  districtLabel,
  districtOptions,
  dongOptions,
  type RegionSelection,
} from "./regionSelection";
import RegionPicker from "./RegionPicker";

/** 활동 지역 한 곳을 시·도 → 시·군·구 → 읍·면·동 순서로 고릅니다(활동 지역 추가 시트 RegionAddSheet). 위 단계를 바꾸면 아래 단계는 비웁니다. */
export default function ActivityRegionField({
  regions,
  value,
  hasCatalogError,
  onRetryCatalog,
  onChange,
}: {
  regions: RegionData[];
  value: RegionSelection;
  hasCatalogError: boolean;
  onRetryCatalog: () => void;
  onChange: (selection: RegionSelection) => void;
}) {
  return (
    <fieldset className="activity-region-field">
      {/* 시트 제목("활동 지역 추가")과 겹치지 않게 화면에서는 숨기고 읽기 도구에만 알립니다. */}
      <legend className="visually-hidden">활동 지역</legend>
      <div className="activity-region-picker">
        <RegionPicker
          label="시·도"
          value={value.sido}
          placeholder="지역 선택"
          options={regions.map((region) => region.name)}
          isDisabled={!regions.length}
          onChange={(sido) => onChange({ sido, district: "", dong: "" })}
        />
        <RegionPicker
          label="시·군·구"
          value={districtLabel(value.district)}
          placeholder="구역 선택"
          options={districtOptions(regions, value.sido)}
          isDisabled={!value.sido}
          onChange={(district) => onChange({ ...value, district: districtFromLabel(district), dong: "" })}
        />
        <RegionPicker
          label="읍·면·동"
          value={value.dong}
          placeholder="동네 선택"
          options={dongOptions(regions, value)}
          isDisabled={!value.district}
          onChange={(dong) => onChange({ ...value, dong })}
        />
      </div>
      {/* 목록을 못 받으면 지역 선택 화면(RegionScreen)처럼 "다시 불러오기" 글자 버튼으로 다시 받습니다. */}
      {hasCatalogError ? (
        <small role="alert">
          지역 목록을 불러오지 못했어요.{" "}
          <button type="button" className="r-text-button" onClick={onRetryCatalog}>
            다시 불러오기
          </button>
        </small>
      ) : (
        <small>행정안전부 법정동 기준으로 지역을 선택해 주세요.</small>
      )}
    </fieldset>
  );
}
