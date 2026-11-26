import type { ReactNode } from "react";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import TasterAvatar from "../../components/TasterAvatar";
import type { Taster } from "../../models/place";
import { matchScoreLabel } from "../../models/trust";
import { activityLabel, introOf } from "./tasterData";

/**
 * 맛객 목록 줄입니다. 큰 얼굴, 이름, 소개 한마디, 오른쪽 > 이고 카드 바탕 없이 줄 사이를 옅은 선으로 나눕니다.
 * - recommend(보드 08-01 추천 아래 줄): 이름 아래 "취향 N% · 지역"
 * - search(보드 08-02 검색 결과): 이름 옆 초록 "취향 N%" 알약, 그 아래 지역
 */
export default function TasterRows({ tasters, variant }: { tasters: Taster[]; variant: "recommend" | "search" }) {
  return (
    <ul className="r-tasters-list">
      {tasters.map((taster) => {
        const area = activityLabel(taster);
        const score = matchScoreLabel(taster);
        return (
          <li key={taster.tasterId}>
            <button type="button" className="r-tasters-row" onClick={() => go("profile", taster.tasterId)}>
              <TasterRowCopy
                taster={taster}
                badge={variant === "search" && score && <span className="r-match r-match--trust">{score}</span>}
                meta={variant === "search" ? area : [score, area].filter(Boolean).join(" · ")}
              />
              <Icon name="chevron" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 맛객 줄 안쪽(큰 얼굴 · 이름과 옆 알약 · 회색 한 줄 · “소개 한마디”)입니다. 오른쪽 >는 줄이 붙입니다. */
function TasterRowCopy({ taster, badge, meta }: { taster: Taster; badge?: ReactNode; meta?: string | null }) {
  return (
    <>
      <TasterAvatar taster={taster} className="r-tasters-avatar r-tasters-avatar--lg" />
      <span className="r-tasters-row__copy">
        <span className="r-tasters-row__name">
          <b>{taster.tasterName}</b>
          {badge}
        </span>
        {meta && <small>{meta}</small>}
        <span className="r-tasters-row__intro">“{introOf(taster)}”</span>
      </span>
    </>
  );
}
