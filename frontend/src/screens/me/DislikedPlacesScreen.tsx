import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import ListMore from "../../components/ListMore";
import PlaceThumb from "../../components/PlaceThumb";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { useListPage } from "../../hooks/useListPage";
import { placePhoto, type Place } from "../../models/place";
import { countByGroup, groupByPeriod } from "../../utils/dateGroups";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { placeQuote, placeRowMeta } from "./placeQuote";

/**
 * 별로였던 곳(#disliked, 보드 14-04): 하트를 풀며 '다녀왔는데 별로였어요'를 고른 곳입니다. 발견·내 지도의 지도에는 마커가 없고,
 * 피드·스토리·맛객 프로필에는 그대로 보이며 상세에 '별로였어요' 뱃지가 붙습니다.
 * 큰 제목과 설명, 회색 안내 상자, 별로라고 한 날의 기간 띠(가볼 곳·내 기록·기록할 곳과 같은 groupByPeriod), 가게 줄(사진 ·
 * 이름 · "분류 · 거리 · 동네"(placeRowMeta) · "별로였어요" · 오른쪽 "되돌리기") 순서입니다. 하트 시트·맛집 상세·기록할 곳의
 * 지우기 시트에서 고릅니다. 별로였던 곳의 가게 정보는 서버 맛집 목록(PlaceQueryService.findAll이 내 별로였던 곳도 담음)에서 찾습니다.
 * 되돌리면 지도에 다시 보이고, 맛객과의 신뢰(경험 엇갈림)에서도 빠집니다.
 */
export default function DislikedPlacesScreen() {
  // 설명 알약의 거리는 위치 권한이 이미 있을 때만(다른 나 탭 목록과 같음)
  const position = useGrantedPosition();
  const app = useAppData();
  const known = new Map([...app.places, ...app.recentPlaces].map((place) => [place.id, place]));
  const disliked = app.dislikedPlaceIds.flatMap((id): Place[] => {
    const place = known.get(id);
    return place ? [place] : [];
  });
  const page = useListPage(disliked);
  const dislikedAt = (place: Place) => app.markedAt.disliked[place.id];
  const bands = groupByPeriod(page.shown, dislikedAt);
  // 띠의 "N곳"은 20개씩 보여 준 만큼이 아니라 그 기간 전체 수입니다(기록할 곳과 같은 countByGroup).
  const bandCounts = countByGroup(groupByPeriod(disliked, dislikedAt));
  // 별로였던 곳 ID는 내 맛집 상태로 받고, 가게 정보는 공개 장소 목록에서 찾으므로 그 목록도 기다립니다.
  const isLoadingFirst = app.myPlacesStatus === "loading" || (app.dislikedPlaceIds.length > 0 && app.isLoading);

  return (
    <main className="r-screen r-me-disliked">
      <TopBar title="별로였던 곳" fallback="my" variant="plain" />
      <div className="r-me-body">
        {/* 말머리 아이콘은 나 탭 바로 가기 줄과 같은 그림입니다(가볼 곳 · 기록할 곳 · 내 기록처럼, 2026-12-04). */}
        <PageIntro
          title={`별로였던 곳 ${disliked.length}곳`}
          message="지도에서 뺀 곳을 확인하고 되돌릴 수 있어요."
          icon="pin-off"
        />
        <p className="r-info-note r-me-disliked__notice">
          <Icon name="info" />
          <span>
            <b>되돌리면 경험 엇갈림에서도 빠집니다.</b>
            다른 맛객의 기록 자체를 지우는 기능은 아닙니다.
          </span>
        </p>
        {disliked.length ? (
          bands.map((band) => (
            <section className="r-me-recent-group" key={band.key} aria-label={band.label}>
              <p className="r-date-band">
                {band.label} <small>{bandCounts[band.key]}곳</small>
              </p>
              <ul className="r-collection-rows r-collection-rows--cards">
                {band.items.map((place) => (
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
                        <em className="is-disliked">별로였어요</em>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="r-card-action r-card-action--secondary r-me-disliked__undo"
                      onClick={() => void app.actions.undoDislike(place.id)}
                    >
                      <Icon name="rotate-ccw" />
                      되돌리기
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : isLoadingFirst ? (
          <Skeleton shape="row" count={2} label="별로였던 곳을 불러오고 있어요…" />
        ) : app.myPlacesStatus === "failed" ? (
          <EmptyState
            tone="error"
            title="별로였던 곳을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: app.actions.reloadMyPlaces }}
          />
        ) : (
          <EmptyState
            icon="map"
            title="아직 별로였던 곳이 없어요"
            message="다녀왔는데 별로였던 곳을 ‘별로였어요’로 남기면 이곳에 모여요. 잘못 골랐다면 여기서 되돌릴 수 있어요."
            action={{ label: "내 지도로 가기", onClick: () => go("mymap"), variant: "primary" }}
          />
        )}
        <ListMore hasMore={page.hasMore} onMore={page.showMore} itemCount={page.shown.length} />
      </div>
    </main>
  );
}
