import { go } from "../../app/navigation";
import { ProfileCover } from "../../components/BrandAssets";
import TasteScore from "../../components/TasteScore";
import type { Taster } from "../../models/place";
import { formatNumber } from "../../utils/format";
import { activityLabel, coverOf, introOf } from "./tasterData";

/**
 * 취향이 잘 맞는 맛객 맨 위의 큰 추천 카드(보드 08-01): 맛객의 배경 사진 위 맨 위 줄에 "추천 맛객" 이름표(왼쪽)와 점수 칩 하나
 * (오른쪽, 아래 맛객 줄과 같은 TasteScore isCompact라 목록 순서와 맞음), 아래쪽에 이름과 그 옆 "구독자 N명 · 기록 N곳" →
 * 활동 지역 한 줄 → 소개 한마디입니다. 세 가지를 한 줄에 이으면 지역이 길 때 줄 중간에서 끊겨 어수선해서(2026-12-02),
 * 길이가 거의 같은 구독자·기록을 이름 옆에 두고 길이가 들쭉날쭉한 지역은 따로 한 줄(넘치면 …)로 뺐습니다. 닉네임이 길면
 * 줄을 바꾸지 않고 닉네임을 …로 줄입니다(맛객 줄 TasterRows와 같음). 사진 위라 구독자·기록은 알약 대신 글자로 둡니다.
 * 사진 위 글자가 잘 읽히도록 아래쪽을 진하게 어둡게 깔고 글자에 그림자를 둡니다. 누르면 프로필로 갑니다.
 */
export default function RecommendCard({ taster, recordCount }: { taster: Taster; recordCount: number }) {
  const area = activityLabel(taster);
  return (
    <button
      type="button"
      className="r-tasters-feature"
      onClick={() => go("profile", taster.tasterId)}
      aria-label={`${taster.tasterName} 프로필 보기`}
    >
      <ProfileCover src={coverOf(taster)} />
      <span className="r-tasters-feature__top">
        <em className="r-tasters-feature__label">추천 맛객</em>
        <TasteScore taster={taster} isCompact />
      </span>
      <span className="r-tasters-feature__copy">
        <span className="r-tasters-feature__name">
          <b className="r-display">{taster.tasterName}</b>
          <small>
            구독자 {formatNumber(taster.subscriberCount ?? 0)}명 · 기록 {formatNumber(recordCount)}곳
          </small>
        </span>
        {area && <small className="r-tasters-feature__area">{area}</small>}
        <span className="r-tasters-feature__intro">“{introOf(taster)}”</span>
      </span>
    </button>
  );
}
