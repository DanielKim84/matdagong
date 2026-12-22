import { useEffect, useState } from "react";
import { useAppData } from "../app/AppData";
import { useCurrentLocation } from "../hooks/useCurrentLocation";
import { usePlacePager } from "../hooks/usePlacePager";
import { useRegionName } from "../hooks/useRegionName";
import { ApiError } from "../services/http";
import { orderByMyPlaces, useKakaoPlaceGroups } from "../screens/me/myPlaceCollection";
import { nearbyEateryPager } from "../services/kakao";
import { notifyMyPlaceChanged } from "../app/myPlaceChanges";
import { saveQuickPlaceDraft } from "../services/places";
import { VISIT_RADIUS_LABEL, VISIT_RADIUS_METERS } from "../models/place";
import { errorMessage, retryLaterMessage } from "../utils/errorMessage";
import { formatDistance } from "../utils/format";
import { distanceMeters, kakaoPlaceCoordinates } from "../utils/geo";
import Icon from "./Icon";
import KakaoPlaceList from "./KakaoPlaceList";
import { useNotificationDialog } from "./NotificationDialog";
import SubScreen from "./SubScreen";
import { Skeleton } from "./ui";

/**
 * 빠른 저장(보드 12-04, 전체 화면): 위 바 "빠른 저장"과 오른쪽 (i), 큰 제목과 설명, 연한 코랄 "현재 위치: 동네" 줄(고른 가게까지 거리),
 * "근처 장소"(지금 위치 1km 안 음식점·카페를 가까운 순으로, 기록하기 1단계와 같은 KakaoPlaceList에 고르기 동그라미,
 * 끝에 닿으면 더 불러옴), 아래 "저장하기"(누르면 오늘 다녀왔는지 확인 창)입니다.
 * 장소만 먼저 임시 저장하고, 사진과 추천 이유는 기록하기의 "빠른 저장한 곳 이어서 쓰기"(PlaceStep)로 나중에 완성합니다.
 * 기록하기와 같은 기준(VISIT_RADIUS_METERS)으로 지금 위치 근처 가게만 저장합니다. 화면을 열면 바로 위치를 확인합니다.
 */
export default function QuickPlaceScreen({ onClose }: { onClose: () => void }) {
  const { accessToken, actions } = useAppData();
  const { alert, confirm } = useNotificationDialog();
  const { location, locationMessage, refreshLocation } = useCurrentLocation(
    `현재 위치 ${VISIT_RADIUS_LABEL} 안의 장소만 저장할 수 있어요.`,
  );
  const region = useRegionName(location);
  const nearby = usePlacePager();
  // 기록하기 1단계와 같은 기준: 이미 내 기록이 있는 가게는 빼고, 기록할 곳·가볼 곳은 알약을 붙여 위로 올립니다.
  const { groups, matches } = useKakaoPlaceGroups(nearby.places.map((place) => place.id));
  const places = orderByMyPlaces(nearby.places, groups);
  // 받은 묶음이 모두 내 기록이라 빈 목록이면 끝에 닿을 줄이 없으니, 남은 쪽이 있을 때 바로 이어 받습니다(기록하기 1단계 PlaceStep과 같음).
  const isAllRecorded = nearby.places.length > 0 && !places.length;
  useEffect(() => {
    if (isAllRecorded && nearby.hasMore && !nearby.isLoadingMore) void nearby.loadMore();
  }, [isAllRecorded, nearby]);
  // 근처 가게를 다시 찾는 번호("다시 불러오기")와, 마지막으로 찾다가 실패했는지입니다.
  const [searchCount, setSearchCount] = useState(0);
  const [isNearbyFailed, setIsNearbyFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = places.find((place) => place.id === selectedId);
  const distanceTo = (place: KakaoPlaceResult) =>
    location ? distanceMeters(location, kakaoPlaceCoordinates(place)) : null;

  useEffect(() => {
    if (!location) return;
    setError("");
    setIsNearbyFailed(false);
    nearby
      .start(() => nearbyEateryPager(location, VISIT_RADIUS_METERS))
      .then(
        (first) => {
          if (first && !first.length)
            setError(`${VISIT_RADIUS_LABEL} 안에서 가게를 찾지 못했어요. 가게 근처에서 다시 열어 주세요.`);
        },
        (cause: unknown) => {
          setIsNearbyFailed(true);
          setError(errorMessage(cause, "근처 장소를 찾지 못했어요."));
        },
      );
  }, [location, searchCount]);

  function explain() {
    actions.notify({
      kind: "info",
      title: "빠른 저장이란?",
      message:
        "가게에 머무는 동안 장소만 먼저 남겨 두는 기능이에요. 사진과 추천 이유는 기록하기에서 이어서 쓸 수 있어요.",
    });
  }

  /**
   * 저장 전에 오늘 직접 다녀왔는지 한 번 묻습니다(맛다공은 직접 다녀온 곳만 남김). 목록 아래 체크 칸으로 두면 가게 목록이
   * 길어질 때 화면 밖으로 밀려 저장 버튼이 왜 안 켜지는지 알 수 없어서 확인 창으로 묻습니다. 1km 안 확인은 서버도 합니다.
   */
  async function save() {
    if (!selected) return;
    const isVisited = await confirm({
      title: "오늘 이 가게에 다녀오셨나요?",
      message: `'${selected.place_name}'에 직접 다녀온 경우에만 저장해 주세요. 저장한 곳은 나 탭 기록할 곳에 남아요.`,
      confirmLabel: "다녀왔어요",
      tone: "info",
      // 다녀온 곳(내 지도 발바닥)과 같은 아이콘입니다.
      icon: "paw",
    });
    if (!isVisited) return;
    setIsBusy(true);
    setError("");
    try {
      const { placeId } = await saveQuickPlaceDraft(accessToken, selected, location);
      // 빠른 저장한 가게는 다녀온 곳이 됩니다. 그 한 곳만 알려 표시·나 탭 수·기록할 곳 줄을 고칩니다.
      notifyMyPlaceChanged(placeId, { visited: true });
      onClose();
      await alert({
        title: "장소를 먼저 저장했어요",
        message: `${selected.place_name}을(를) 저장했어요. 기록하기에서 ‘빠른 저장한 곳 이어서 쓰기’를 누르면 기록을 이어서 완성할 수 있어요.`,
        tone: "success",
      });
    } catch (cause) {
      const message = errorMessage(cause, retryLaterMessage("장소를 저장하지 못했어요."));
      // 이미 기록했거나 빠른 저장한 곳이면 서버가 409로 알려 줍니다(QuickDraftService.ALREADY_RECORDED · ALREADY_SAVED).
      // 미리 묻는 확인 요청 없이 저장 한 번으로 보고(2026-12-11), 두 경우는 서버 문구로 나눠 그대로 보여 줍니다.
      if (cause instanceof ApiError && cause.status === 409) {
        await alert({ title: "이미 저장된 가게예요", message, tone: "info" });
      } else {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <SubScreen
      title="빠른 저장"
      onClose={onClose}
      className="r-quick-screen"
      right={
        <button type="button" className="r-icon-button" onClick={explain} aria-label="빠른 저장 안내">
          <Icon name="info" />
        </button>
      }
      footer={
        <button
          type="button"
          className="r-button r-button--primary"
          disabled={!selected || isBusy}
          onClick={() => void save()}
        >
          {isBusy ? "저장하는 중…" : "저장하기"}
        </button>
      }
    >
      <div className="r-record-title">
        <h2 className="r-display">
          지금 방문한 가게를
          <br />
          간단히 기록해 보세요.
        </h2>
        <p className="r-muted">
          가게 반경 {VISIT_RADIUS_LABEL} 안에서만 빠른 저장이 가능해요.
          <br />
          추천 기록과 달리, 방문 사실을 간단히 남기는 기능이에요.
        </p>
      </div>

      {location ? (
        <p className="r-quick-screen__here">
          <Icon name="locate" />
          <b>현재 위치: {region || "확인 중"}</b>
          {selected && <span>가게까지 {formatDistance(distanceTo(selected))}</span>}
        </p>
      ) : (
        <div className="r-record-location">
          <Icon name="locate" />
          <span>{locationMessage}</span>
          <button type="button" className="r-text-button" onClick={refreshLocation}>
            다시 확인
          </button>
        </div>
      )}

      {/* 위치를 몰라 근처 가게가 없어도 보드 12-04처럼 "근처 장소" 자리는 두고 짧은 안내를 남깁니다. */}
      <section className="r-quick-screen__part" aria-labelledby="quick-nearby-title">
        <h3 id="quick-nearby-title">근처 장소</h3>
        {places.length === 0 && (nearby.isLoading || (isAllRecorded && nearby.hasMore)) ? (
          <Skeleton count={3} label="근처 가게를 찾고 있어요…" />
        ) : places.length === 0 && isNearbyFailed ? (
          <p className="r-muted r-quick-screen__empty">
            근처 가게를 찾지 못했어요.{" "}
            <button type="button" className="r-text-button" onClick={() => setSearchCount((count) => count + 1)}>
              다시 불러오기
            </button>
          </p>
        ) : places.length === 0 ? (
          <p className="r-muted r-quick-screen__empty">지금 위치 {VISIT_RADIUS_LABEL} 안의 가게가 여기에 보여요.</p>
        ) : (
          <KakaoPlaceList
            label="근처 장소"
            caption={`지금 위치 ${VISIT_RADIUS_LABEL} 안 · 가까운 순`}
            places={places}
            groups={groups}
            matches={matches}
            selectedId={selectedId}
            onSelect={(place) => setSelectedId(place.id)}
            location={location}
            hasMore={nearby.hasMore}
            isLoadingMore={nearby.isLoadingMore}
            onLoadMore={() => void nearby.loadMore()}
            trailing={
              <span className="r-quick-screen__radio" aria-hidden="true">
                <Icon name="check" />
              </span>
            }
          />
        )}
      </section>

      {error && (
        <p className="r-error-box" role="alert">
          {error}
        </p>
      )}
    </SubScreen>
  );
}
