import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import PlaceThumb from "../../components/PlaceThumb";
import SubscribedPhotoBadge from "../../components/SubscribedPhotoBadge";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import type { MyPlaceItem, MyPlaceQuery } from "../../services/places";
import { LIST_RULES } from "../../models/appRules";
import { placePhoto, placeRowMeta } from "../../models/place";
import { placeQuote } from "../../models/recordReason";
import { countByDayGroups, groupByDay } from "../../utils/dateGroups";

const RECENT_QUERY: MyPlaceQuery = { kind: "RECENT" };
/**
 * 날마다 띠로 나누는 기간입니다. 서버가 날마다 수를 보내는 기간(shared/app-rules.json list.dayBandPastDays)과 같습니다. 최근 본 곳을
 * 남기는 기간은 관리자 "운영 설정"(최근 본 곳 보관, 처음 15일)이라 처음 값에서는 모두 날마다 나뉘고, 더 길게 바꾸면 그보다 오래된 곳과
 * 시각을 모르는 곳이 "그 전"에 모입니다.
 */
const DAY_OPTIONS = { dailyPastDays: LIST_RULES.dayBandPastDays, olderLabel: "그 전" };

/**
 * 최근 본 곳(#recent, 보드 14-02): 뒤로 버튼만 있는 바, 큰 제목과 설명, 회색 안내 상자 아래 최근에 연 맛집 줄
 * (사진 · 이름 · "분류 · 거리 · 동네"(placeRowMeta) · 한 줄 인용 · >)입니다. 거리는 위치 권한이 이미 허용됐을 때만 붙습니다.
 * 보드처럼 마지막으로 본 날로 나눠 연한 코랄 날짜 띠(.r-date-band) "오늘 · 11월 27일 (금) 2곳"을 둡니다(알림과 같은 groupByDay,
 * 서버가 운영 설정의 보관 기간(처음 15일) 안에 본 곳만 주므로 처음 값에서는 모두 날마다 나뉨). 카드 오른쪽 위 하트로 상세에 들어가지 않고 가볼 곳에 넣고 뺍니다(빈 회색 하트 →
 * 바로 저장, 채워진 코랄 하트 → 하트 풀기 선택 창, 가볼 곳 목록과 같은 chooseLike). 맛집 상세처럼 다녀온 곳(내 기록 · 빠른 저장 ·
 * 별로였어요)에는 하트를 두지 않습니다. 하트는 보드에 없지만 보드 적용 때 빠진 기능이라 되살렸습니다(2026-12-28, board-gaps.md). 목록은 서버가 마지막으로 본 때 최신순으로 20곳씩 나눠 줍니다(useMyPlaceList).
 */
export default function RecentScreen() {
  const app = useAppData();
  const position = useGrantedPosition();
  const list = useMyPlaceList(RECENT_QUERY);
  // 맛집 상세(PlaceDetailScreen hasVisited)와 같은 규칙: 다녀온 곳은 이미 가 본 곳이라 하트(가볼 곳 저장)를 두지 않습니다.
  const hasVisited = (placeId: string) =>
    app.recordedPlaceIds.includes(placeId) ||
    app.visitedPlaceIds.includes(placeId) ||
    app.dislikedPlaceIds.includes(placeId);
  const recent = list.items;
  const groups = groupByDay(recent, (item: MyPlaceItem) => item.at, DAY_OPTIONS);
  // 띠의 "N곳"은 받은 만큼이 아니라 그날 전체 수입니다(서버가 센 날마다 수, 알림함과 같은 countByDayGroups).
  const groupCounts = list.first ? countByDayGroups(list.first.dayCounts, DAY_OPTIONS, list.first.totalCount) : null;
  return (
    <main className="r-screen r-me-collections">
      <TopBar title="최근 본 곳" fallback="my" variant="plain" />
      <div className="r-me-body">
        {/* 말머리 아이콘은 나 탭 바로 가기 줄과 같은 그림입니다(가볼 곳 · 기록할 곳 · 내 기록처럼, 2026-12-04). */}
        <PageIntro
          // 수는 받은 뒤에만 붙입니다(받는 중·못 받았을 때 "0곳"으로 보이지 않게).
          title={list.first ? `최근 본 곳 ${list.first.totalCount}곳` : "최근 본 곳"}
          message="최근에 열람한 맛집으로 돌아가세요."
          icon="clock"
        />
        <p className="r-info-note">
          <Icon name="info" />
          최근 열람은 방문 사실을 뜻하지 않아요.
        </p>
        {!recent.length && list.status === "loading" ? (
          <Skeleton shape="row" count={4} label="최근 본 곳을 불러오고 있어요…" />
        ) : !recent.length && list.status === "failed" ? (
          <EmptyState
            tone="error"
            title="최근 본 곳을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: list.retry }}
          />
        ) : recent.length ? (
          groups.map((group) => (
            <section className="r-me-recent-group" key={group.key} aria-label={group.label}>
              <p className="r-date-band">
                {group.label} <small>{groupCounts?.[group.key] ?? group.items.length}곳</small>
              </p>
              <ul className="r-collection-rows r-collection-rows--cards">
                {group.items.map(({ place }) => (
                  <li key={place.id} className="r-collection-row">
                    <button type="button" className="r-collection-row__main" onClick={() => go("place", place.id)}>
                      <span className="r-collection-row__photo">
                        <PlaceThumb
                          place={place}
                          photo={placePhoto(place)}
                          fallback="icon"
                          badge={<SubscribedPhotoBadge place={place} />}
                        />
                      </span>
                      <span className="r-collection-row__copy">
                        <b>{place.name}</b>
                        <small className="r-list-meta">{placeRowMeta(place, position)}</small>
                        {placeQuote(place) && <q>{placeQuote(place)}</q>}
                        <PlaceTastersLine place={place} />
                      </span>
                      <Icon name="chevron" />
                    </button>
                    {!hasVisited(place.id) && (
                      <button
                        type="button"
                        className="r-collection-row__heart"
                        aria-label={`${place.name} ${app.likedPlaceIds.includes(place.id) ? "하트 풀기" : "가볼 곳에 저장"}`}
                        aria-pressed={app.likedPlaceIds.includes(place.id)}
                        onClick={() => void app.actions.chooseLike(place.id, place)}
                      >
                        <Icon name="heart" filled={app.likedPlaceIds.includes(place.id)} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <EmptyState
            icon="clock"
            title="최근 본 곳이 없어요"
            message="맛집 상세를 열어 보면 이곳에 차례로 남아요."
            action={{ label: "맛집 둘러보기", onClick: () => go("home") }}
          />
        )}
        <ListMore
          hasMore={list.hasMore}
          onMore={list.loadMore}
          itemCount={recent.length}
          isLoading={list.isLoadingMore}
          isFailed={list.isMoreFailed}
        />
      </div>
    </main>
  );
}
