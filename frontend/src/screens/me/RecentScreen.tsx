import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceTastersLine from "../../components/PlaceTastersLine";
import PlaceThumb from "../../components/PlaceThumb";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { useListPage } from "../../hooks/useListPage";
import { placePhoto, type Place } from "../../models/place";
import { countByGroup, groupByDay } from "../../utils/dateGroups";
import { placeQuote, placeRowMeta } from "./placeQuote";

/**
 * 최근 본 곳(#recent, 보드 14-02): 뒤로 버튼만 있는 바, 큰 제목과 설명, 회색 안내 상자 아래 최근에 연 맛집 줄
 * (사진 · 이름 · "분류 · 거리 · 동네"(placeRowMeta) · 한 줄 인용 · >)입니다. 거리는 위치 권한이 이미 허용됐을 때만 붙습니다.
 * 보드처럼 마지막으로 본 날로 나눠 연한 코랄 날짜 띠(.r-date-band) "오늘 · 11월 27일 (금) 2곳"을 둡니다(알림과 같은 groupByDay,
 * 서버가 15일 안에 본 곳만 주므로 모두 날마다 나뉨).
 */
export default function RecentScreen() {
  const app = useAppData();
  const position = useGrantedPosition();
  // 최근 본 곳은 15일까지만 남아(장소 모듈 RecentPlaceService.RETENTION_DAYS) 모두 날마다 나뉩니다. 시각을 모르는 곳만 "그 전"에 모읍니다(다른 목록의 기간 이름과 같음).
  const page = useListPage(app.recentPlaces);
  const viewedAt = (place: Place) => app.recentViewedAt[place.id];
  const dayOptions = { dailyPastDays: 15, olderLabel: "그 전" };
  const groups = groupByDay(page.shown, viewedAt, dayOptions);
  // 띠의 "N곳"은 20개씩 보여 준 만큼이 아니라 그날 전체 수입니다(다른 나 탭 목록과 같은 countByGroup).
  const groupCounts = countByGroup(groupByDay(app.recentPlaces, viewedAt, dayOptions));
  return (
    <main className="r-screen r-me-collections">
      <TopBar title="최근 본 곳" fallback="my" variant="plain" />
      <div className="r-me-body">
        {/* 말머리 아이콘은 나 탭 바로 가기 줄과 같은 그림입니다(가볼 곳 · 기록할 곳 · 내 기록처럼, 2026-12-04). */}
        <PageIntro
          title={`최근 본 곳 ${app.recentPlaces.length}곳`}
          message="최근에 열람한 맛집으로 돌아가세요."
          icon="clock"
        />
        <p className="r-info-note">
          <Icon name="info" />
          최근 열람은 방문 사실을 뜻하지 않습니다.
        </p>
        {!app.recentPlaces.length && app.myPlacesStatus === "loading" ? (
          <Skeleton shape="row" count={4} label="최근 본 곳을 불러오고 있어요…" />
        ) : !app.recentPlaces.length && app.myPlacesStatus === "failed" ? (
          <EmptyState
            tone="error"
            title="최근 본 곳을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: app.actions.reloadMyPlaces }}
          />
        ) : app.recentPlaces.length ? (
          groups.map((group) => (
            <section className="r-me-recent-group" key={group.key} aria-label={group.label}>
              <p className="r-date-band">
                {group.label} <small>{groupCounts[group.key]}곳</small>
              </p>
              <ul className="r-collection-rows r-collection-rows--cards">
                {group.items.map((place) => (
                  <li key={place.id} className="r-collection-row">
                    <button type="button" className="r-collection-row__main" onClick={() => go("place", place.id)}>
                      <span className="r-collection-row__photo">
                        <PlaceThumb
                          place={place}
                          photo={placePhoto(place, undefined, app.photoFor(place.id))}
                          fallback="icon"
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
            action={{ label: "맛집 둘러보기", onClick: () => go("home"), variant: "primary" }}
          />
        )}
        <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
      </div>
    </main>
  );
}
