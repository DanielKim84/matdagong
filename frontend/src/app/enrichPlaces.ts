/**
 * 서버에서 받은 장소·기록·맛객 목록을 화면이 쓰는 모양으로 합칩니다. 상태 없이 입력만으로 계산합니다.
 * App이 그릴 때마다 부르며, 결과는 useAppData()로 화면에 넘어갑니다.
 */
import type { ActiveSubscription, IncomingSubscription, MyProfile } from "../models/community";
import { matchesAllWords } from "../utils/search";
import { MY_TASTER_ID, type Place, type Taster } from "../models/place";
import { compareByTrust, isTrustedTaster } from "../models/trust";

type PlaceSources = {
  /** 발견 지도 검색 결과(보이는 지도 범위 또는 검색어로 받은 장소) */
  places: Place[];
  /** 내가 하트했거나 다녀왔거나 별로였다고 남긴 장소(/places/marked). 내 지도·나 탭·별로였던 곳이 씁니다. */
  markedPlaces: Place[];
  myPlaceRecords: Place[];
  recentPlaces: Place[];
  /** 상세 화면(#place/<id>)용으로 따로 받은 장소 */
  detail: Place | null;
  routeId: string;
  communityTasters: Taster[];
  subscriptions: ActiveSubscription[];
  incomingSubscriptions: IncomingSubscription[];
  myProfile: MyProfile | null;
  displayName: string;
  /** 지도 검색어. 비공개 기록도 같은 검색어로 거릅니다. */
  query: string;
  isMyTasterId: (tasterId: string) => boolean;
  /** 공개 기록을 남긴 맛객(서버가 센 맛객 숫자 app/useTasterStats의 키). 맛객 탭 둘러보기·추천은 이 맛객만 보여 줍니다. */
  publicTasterIds: ReadonlySet<string>;
};

/** 장소마다 작성자 사진·캐릭터를 커뮤니티 프로필로 채우고, 내 기록 ID를 MY_TASTER_ID로 바꾸고, 맛객·구독 목록을 합칩니다. */
export function enrichPlaces({
  places,
  markedPlaces,
  myPlaceRecords,
  recentPlaces,
  detail,
  routeId,
  communityTasters,
  subscriptions,
  incomingSubscriptions,
  myProfile,
  displayName,
  query,
  isMyTasterId,
  publicTasterIds,
}: PlaceSources) {
  /**
   * 장소 응답에는 작성자 사진·캐릭터가 없고(services/places가 기본값으로 둠) 이름도 기록할 때의 값일 수 있으므로,
   * 화면에 보이는 이름·사진·배경은 커뮤니티 프로필로 채웁니다. 프로필을 찾지 못한 맛객은 기본 캐릭터로 남습니다.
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
        const profile = communityTasters.find((taster) => taster.tasterId === author.tasterId);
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
            }
          : author;
      }),
    };
  }

  // "피하고 싶은 조건"(예: 노키즈존)이 있는 장소는 서버가 빼고 보냅니다(장소 모듈 AvoidedPlaces, 2026-12-15). 화면에서 거르면
  // 피드 한 묶음 수가 모자라 보여서 옮겼습니다. 조건을 바꾸면 발견 지도는 usePlaceSearch가 다시 받고, 피드·맛객 프로필은 화면을
  // 다시 열 때 새로 받습니다.
  /** 화면마다 따로 받은 장소(피드·맛객 프로필)도 발견 지도와 같게 작성자 프로필을 채웁니다. */
  const preparePlaces = (list: Place[]) => list.map(enrichPlace);
  const allPlaces = preparePlaces(places);
  const marked = markedPlaces.map(enrichPlace);
  const profileAccountIds = new Set([
    ...subscriptions.map((subscription) => subscription.targetAccountId),
    ...incomingSubscriptions.map((subscription) => subscription.subscriberAccountId),
  ]);
  const registered = myPlaceRecords
    .filter((place) => place.tasters.some((taster) => isMyTasterId(taster.tasterId)))
    .map(enrichPlace);
  const privateRecords = registered
    .filter((place) => place.tasters.some((taster) => taster.visibility === "PRIVATE"))
    // 서버 장소 검색과 같은 규칙: 띄어 쓴 단어마다 이름 · 분류 · 주소 중 어딘가에 맞아야 합니다(utils/search).
    .filter((place) => matchesAllWords([place.name, place.category, place.address], query));
  const activePlace = detail?.id === routeId ? enrichPlace(detail) : listedWithMyRecord(routeId);
  /**
   * 상세 응답이 오기 전(또는 실패했을 때) 보여 줄 장소입니다. 지도 목록 버전에는 공개 기록만 있어(서버 search·marked) 내 나만 보기
   * 기록이 빠지고, 내 기록 목록(records/mine) 버전에는 내 기록만 있으므로 둘을 합칩니다. 목록 버전만 쓰면 나만 보기 기록이
   * 있는 곳이 잠깐 "다녀온 곳 · 아직 기록 없음"으로 보였습니다.
   */
  function listedWithMyRecord(id: string | undefined): Place | undefined {
    const listed = [...allPlaces, ...marked].find((place) => place.id === id);
    const mine = registered.find((place) => place.id === id);
    if (!listed || !mine) return listed ?? mine;
    const myRecords = mine.tasters.filter((taster) => isMyTasterId(taster.tasterId));
    return { ...listed, tasters: [...myRecords, ...listed.tasters.filter((taster) => !isMyTasterId(taster.tasterId))] };
  }
  const tasterById = new Map(
    [...marked, ...allPlaces].flatMap((place) => place.tasters).map((taster) => [taster.tasterId, taster]),
  );
  // 공개 작성자와 현재 구독 관계가 있는 계정은 지도에 장소가 없어도 프로필을 열 수 있습니다.
  communityTasters
    .filter((taster) => publicTasterIds.has(taster.tasterId) || profileAccountIds.has(taster.tasterId))
    .forEach((taster) => tasterById.set(taster.tasterId, taster));
  // 맛객 탭 둘러보기·검색(보드 08-01·08-02)은 공개 기록을 남긴 맛객만 보여 줍니다. 위 tasterById는 구독 관계만 있는 계정도
  // 프로필을 열 수 있게 담으므로, 목록에 쓰면 "기록 0곳" 구독자가 섞입니다(피드 추천 recommendedTasters와 같은 기준).
  const browseTasters = [...tasterById.values()].filter((taster) => publicTasterIds.has(taster.tasterId));
  const subscriptionIds = subscriptions.map((subscription) => subscription.targetAccountId);
  const recommendedTasters = communityTasters
    .filter((taster) => publicTasterIds.has(taster.tasterId))
    .filter(
      (taster) =>
        ((taster.matchScore ?? 0) > 0 || isTrustedTaster(taster)) && !subscriptionIds.includes(taster.tasterId),
    )
    .sort(compareByTrust);

  return {
    places: allPlaces,
    markedPlaces: marked,
    preparePlaces,
    privatePlaces: privateRecords,
    myRecords: registered,
    recentPlaces: recentPlaces.map(enrichPlace),
    activePlace,
    tasters: [...tasterById.values()],
    browseTasters,
    tasterById,
    subscriptionIds,
    recommendedTasters,
    /** 수정할 내 기록(#register/<id>)을 내 기록에서 찾습니다. */
    editablePlace: (id: string) => registered.find((place) => place.id === id),
    /** 목록 타일에는 내가 올린 사진을 우선 보여줍니다. 없으면 타일이 기본 이미지를 고릅니다. */
    photoFor: (id: string) =>
      [...allPlaces, ...marked, ...privateRecords, ...myPlaceRecords]
        .find((place) => place.id === id)
        ?.tasters.find((taster) => isMyTasterId(taster.tasterId))?.photos?.[0],
  };
}
