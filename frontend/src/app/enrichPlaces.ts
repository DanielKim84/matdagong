/**
 * 서버에서 받은 장소와 받아 둔 맛객 프로필(app/useTasterProfiles)을 화면이 쓰는 모양으로 합칩니다. 상태 없이 입력만으로
 * 계산합니다. App·GuestApp이 useMemo로 입력(상세 · 맛객 프로필 · 내 표시)이 바뀔 때만 부르며, 결과는 useAppData()로 화면에 넘어갑니다.
 *
 * 목록(발견·피드·내 장소 등)은 화면마다 서버에서 나눠 받고 카드에 그릴 기록만 담겨 있어(PlaceSummary, 2026-12-22 점검 4·7번) 여기를
 * 거치지 않고, 대표 맛객의 얼굴·신뢰·취향 %는 화면이 tasterById에서 찾습니다(components/PlaceTastersLine). 모든 기록을 담은 맛집 상세만
 * 작성자 프로필을 여기서 채웁니다.
 */
import type { MyProfile } from "../models/community";
import { MY_TASTER_ID, previewPlace, type Place, type PlaceSummary, type Taster } from "../models/place";
import { placePreviewOf } from "./placePreviews";

type PlaceSources = {
  /** 상세 화면(#place/<id>)용으로 따로 받은 장소 */
  detail: Place | null;
  routeId: string;
  /** 받아 둔 맛객 프로필(app/useTasterProfiles). 상세 작성자 이름·사진·신뢰·취향 %를 여기서 채웁니다. */
  tasterById: ReadonlyMap<string, Taster>;
  myProfile: MyProfile | null;
  displayName: string;
  isMyTasterId: (tasterId: string) => boolean;
};

/**
 * 장소들에 기록을 남긴 다른 맛객의 ID입니다. App·화면이 이 맛객의 프로필만 받아 두도록(app/useTasterProfiles request) 넘깁니다.
 * 목록 줄은 대표 맛객(lead)과 사진 위 구독 알약의 맛객(subscribedTasterId), 상세는 모든 작성자입니다. 내 기록은 내 프로필로 채우므로 뺍니다.
 */
export function authorIdsOf(
  places: (Place | PlaceSummary | null | undefined)[],
  isMyTasterId: (tasterId: string) => boolean,
): string[] {
  const ids = new Set<string>();
  places.forEach((place) => {
    if (!place) return;
    const authors =
      "tasters" in place
        ? place.tasters.map((taster) => taster.tasterId)
        : [place.lead?.tasterId, place.subscribedTasterId];
    authors.forEach((id) => {
      if (id && !isMyTasterId(id)) ids.add(id);
    });
  });
  return [...ids];
}

/** 맛집 상세의 작성자 사진·캐릭터를 커뮤니티 프로필로 채우고, 내 기록 ID를 MY_TASTER_ID로 바꿉니다. */
export function enrichPlaces({ detail, routeId, tasterById, myProfile, displayName, isMyTasterId }: PlaceSources) {
  /**
   * 상세 응답에는 작성자 사진·캐릭터가 없고(services/places가 기본값으로 둠) 이름도 기록할 때의 값일 수 있으므로,
   * 화면에 보이는 이름·사진·배경은 받아 둔 커뮤니티 프로필로 채웁니다. 아직 받지 못했거나(받는 중) 가려진 맛객은 기본 캐릭터로 남습니다.
   * 내 기록은 tasterId를 MY_TASTER_ID("me")로 바꿉니다.
   */
  function enrichPlace(place: Place): Place {
    return {
      ...place,
      tasters: place.tasters.map((author) => {
        if (isMyTasterId(author.tasterId))
          return {
            ...author,
            tasterId: MY_TASTER_ID,
            tasterName: myProfile?.nickname ?? displayName,
            avatar: myProfile?.profileImgUrl ?? "",
            avatarVariant: myProfile?.avatarVariant ?? author.avatarVariant,
          };
        const profile = tasterById.get(author.tasterId);
        return profile
          ? {
              ...author,
              ...profile,
              note: author.note,
              menus: author.menus,
              photos: author.photos,
              tags: author.tags,
              tagGroups: author.tagGroups,
              visitConditions: author.visitConditions,
              visibility: author.visibility,
              partial: author.partial,
            }
          : author;
      }),
    };
  }

  /**
   * 상세 응답이 오기 전(또는 실패했을 때) 보여 줄 장소입니다. 최근에 목록에서 받은 줄(app/placePreviews, 내 장소 목록은 내 기록 mine도
   * 담김)의 내 기록·대표 기록만으로 잠깐 그립니다(models/place previewPlace).
   */
  function listedPreview(id: string | undefined): Place | undefined {
    const summary = placePreviewOf(id);
    return summary ? enrichPlace(previewPlace(summary, MY_TASTER_ID)) : undefined;
  }
  const activePlace = detail?.id === routeId ? enrichPlace(detail) : listedPreview(routeId);

  return { activePlace };
}
