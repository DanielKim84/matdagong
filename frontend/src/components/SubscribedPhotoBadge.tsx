import { useAppData } from "../app/AppData";
import type { PlaceSummary } from "../models/place";
import TasterAvatar from "./TasterAvatar";

/**
 * 장소 카드 사진 왼쪽 위의 코랄 알약(맛객 얼굴 + "구독", 여럿이면 "구독 3명")입니다. 내가 구독한 맛객이 이 장소에 공개 기록을 남겼으면
 * 그립니다: 서버가 센 수(place.subscribedCount)와 그중 가장 나중에 기록한 맛객(subscribedTasterId)의 얼굴입니다. 카드 4줄의 대표 맛객은
 * 믿고 가는 맛객이 먼저라 구독한 맛객이 아닐 수 있어 대표와 따로 봅니다(2026-12-28 사용자 결정: 구독한 맛객 여럿이 기록한 곳은 수로).
 * 4줄 이름 옆에 두면 "맛객 민지 외 1명"이 잘려서 사진 위에 얹었고, 글자만 두면 가게를 구독한 것처럼 읽혀 얼굴을 함께 넣었습니다.
 * 오른쪽 위는 하트·"내 기록" 자리라 왼쪽 위입니다. 얼굴은 받아 둔 맛객 프로필(tasterById)에서 가져오고, 아직 받지 못했으면 글자만 보입니다.
 * 발견·내 지도 목록(PlaceCard photoBadge), 가볼 곳, 최근 본 곳, 장소 검색(PlaceSearchList)이 PlaceThumb의 badge로 함께 씁니다.
 * 피드 "전체" 탭은 카드 하나가 기록 하나라 그 기록을 쓴 맛객(tasterId)이 구독한 맛객일 때만 한 명으로 그립니다.
 */
export default function SubscribedPhotoBadge(
  props: { place: Pick<PlaceSummary, "subscribedCount" | "subscribedTasterId"> } | { tasterId: string },
) {
  const { subscriptionIds, tasterById } = useAppData();
  const tasterId = "place" in props ? props.place.subscribedTasterId : props.tasterId;
  const count = "place" in props ? props.place.subscribedCount : subscriptionIds.includes(props.tasterId) ? 1 : 0;
  if (!tasterId || count < 1) return null;
  const profile = tasterById.get(tasterId);
  return (
    <em className={`r-subscribed-badge ${profile ? "has-face" : ""}`}>
      {profile && <TasterAvatar taster={profile} />}
      {count > 1 ? `구독 ${count}명` : "구독"}
    </em>
  );
}
