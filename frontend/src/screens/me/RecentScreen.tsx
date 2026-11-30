import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceThumb from "../../components/PlaceThumb";
import { EmptyState, PageIntro, TopBar } from "../../components/ui";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { useListPage } from "../../hooks/useListPage";
import { placeNeighborhood, placePhoto } from "../../models/place";
import { groupByDay } from "../../utils/dateGroups";
import { formatDistance, mainCategory } from "../../utils/format";
import { distanceMeters } from "../../utils/geo";
import { placeQuote } from "./placeQuote";

/**
 * 최근 본 곳(#recent, 보드 14-02): 뒤로 버튼만 있는 바, 큰 제목과 설명, 회색 안내 상자 아래 최근에 연 맛집 줄
 * (사진 · 이름 · "분류 · 동네 · 거리" · 한 줄 인용 · >)입니다. 거리는 위치 권한이 이미 허용됐을 때만 붙습니다.
 * 보드처럼 마지막으로 본 날로 나눠 연한 코랄 날짜 띠(.r-date-band) "오늘 · 11월 27일 (금) 2곳"을 둡니다(알림과 같은 groupByDay,
 * 서버가 15일 안에 본 곳만 주므로 모두 날마다 나뉨).
 */
export default function RecentScreen() {
  const app = useAppData();
  const position = useGrantedPosition();
  // 최근 본 곳은 15일까지만 남아(장소 모듈 RecentPlaceService.RETENTION_DAYS) 모두 날마다 나뉩니다. 시각을 모르는 곳만 "이전"에 모읍니다.
  const page = useListPage(app.recentPlaces);
  const groups = groupByDay(page.shown, (place) => app.recentViewedAt[place.id], {
    dailyPastDays: 15,
    olderLabel: "이전",
  });
  return (
    <main className="r-screen r-me-collections">
      <TopBar title="최근 본 곳" fallback="my" variant="plain" />
      <div className="r-me-body">
        <PageIntro title={`최근 본 곳 ${app.recentPlaces.length}곳`} message="최근에 열람한 맛집으로 돌아가세요." />
        <p className="r-info-note">
          <Icon name="info" />
          최근 열람은 방문 사실을 뜻하지 않습니다.
        </p>
        {app.recentPlaces.length ? (
          groups.map((group) => (
            <section className="r-me-recent-group" key={group.key} aria-label={group.label}>
              <p className="r-date-band">
                {group.label} <small>{group.items.length}곳</small>
              </p>
              <ul className="r-collection-rows">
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
                        <small>
                          {[
                            mainCategory(place.category),
                            placeNeighborhood(place),
                            position ? formatDistance(distanceMeters(position, place)) : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                        {placeQuote(place) && <q>{placeQuote(place)}</q>}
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
            title="최근 본 맛집이 없어요"
            message="맛집 상세를 열어 보면 이곳에 차례로 남아요."
            action={{ label: "맛집 둘러보기", onClick: () => go("home"), variant: "primary" }}
            className="r-me-empty"
          />
        )}
        <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
      </div>
    </main>
  );
}
