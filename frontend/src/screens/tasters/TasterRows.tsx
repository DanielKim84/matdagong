import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import type { Taster } from "../../models/place";
import TasterCard from "./TasterCard";
import type { BrowseSort } from "../../models/community";
import { introOf } from "./tasterData";

/**
 * 맛객 목록 줄(맛객 탭 추천 아래 줄 08-01, 검색 결과 08-02)입니다. 공통 사람 카드(TasterCard)에 마지막 줄로 소개 한마디 한 줄(…)을
 * 둡니다. 맛객 탭은 처음 보는 사람을 고르는 곳이라 소개가 꼭 필요하고, 목록은 훑어보는 곳이라 한 줄만 보이고 전체 소개는 프로필에서
 * 봅니다. sort를 주면 그 기준의 수(구독자순 · 기록순)만 코랄로 강조합니다.
 */
export default function TasterRows({
  tasters,
  recordCountOf,
  sort,
}: {
  tasters: Taster[];
  recordCountOf: (taster: Taster) => number;
  sort?: BrowseSort;
}) {
  const { subscriptionIds } = useAppData();
  return (
    <ul className="r-tasters-list">
      {tasters.map((taster) => (
        <li key={taster.tasterId}>
          <TasterCard
            taster={taster}
            stats={{ subscriberCount: taster.subscriberCount ?? 0, recordCount: recordCountOf(taster) }}
            sort={sort}
            isSubscribed={subscriptionIds.includes(taster.tasterId)}
            footer={<q className="r-tasters-row__intro">{introOf(taster)}</q>}
            onClick={() => go("profile", taster.tasterId)}
            label={`${taster.tasterName} 프로필 보기`}
          />
        </li>
      ))}
    </ul>
  );
}
