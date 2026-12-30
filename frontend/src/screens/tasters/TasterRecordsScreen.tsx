import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceCard from "../../components/PlaceCard";
import SubScreen from "../../components/SubScreen";
import VisibilityPill from "../../components/VisibilityPill";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { placeRowMeta } from "../../models/place";
import { tasterQuote } from "../../models/recordReason";
import type { TasterRecord } from "./tasterData";

/**
 * 맛객 프로필 "추천 맛집 N곳 ›"을 누르면 여는 전체 목록(전체 화면)입니다. 프로필의 가로 사진 칸(TasterRecords)은 몇 곳만 훑어보고,
 * 여기서는 모든 추천 맛집을 공용 맛집 카드(PlaceCard: 사진 · 이름 · "분류 · 거리 · 동네" · 이 맛객의 한 줄 추천 · ›)로 세로로 봅니다.
 * 누르면 맛집 상세로 갑니다. 사진은 TasterRecords와 같이 이 맛객의 기록 사진만 쓰고, 내 프로필이면 4줄에 공개 범위 알약(기록 달력과 같음)을 둡니다.
 * 다른 맛객(useTasterPlaces)도 내 프로필(내 기록 목록 useMyPlaceList)도 서버에서 20곳씩 이어 받습니다(paging).
 */
export default function TasterRecordsScreen({
  tasterName,
  records,
  isOwn,
  paging,
  onClose,
}: {
  tasterName: string;
  records: TasterRecord[];
  isOwn: boolean;
  /** 서버에서 이어 받는 목록의 더 보기 */
  paging: { hasMore: boolean; isLoadingMore: boolean; isMoreFailed: boolean; loadMore: () => void };
  onClose: () => void;
}) {
  const position = useGrantedPosition();
  return (
    <SubScreen title={`${tasterName}의 추천 맛집`} onClose={onClose} className="r-taster-records-screen">
      <ul className="r-taster-records-screen__list">
        {records.map(({ place, entry }) => {
          const headline = tasterQuote(entry);
          return (
            <li key={place.id}>
              <PlaceCard
                place={place}
                photo={entry.photo ?? undefined}
                meta={placeRowMeta(place, position)}
                detail={headline && <q className="r-place-card__note">{headline}</q>}
                status={isOwn && <VisibilityPill isPublic={entry.visibility !== "PRIVATE"} />}
                trailing={<Icon name="chevron" />}
                onOpen={() => go("place", place.id)}
              />
            </li>
          );
        })}
      </ul>
      <ListMore
        hasMore={paging.hasMore}
        onMore={paging.loadMore}
        itemCount={records.length}
        isLoading={paging.isLoadingMore}
        isFailed={paging.isMoreFailed}
      />
    </SubScreen>
  );
}
