/** 카카오 지도 SDK 불러오기와 카카오 장소 검색입니다. SDK는 한 번만 불러와 지도와 검색이 함께 씁니다. */
import { distanceMeters, kakaoPlaceCoordinates, type Coordinates } from "../utils/geo";

let sdkPromise: Promise<void> | undefined;

// 내 지도 검색 한 번에 받을 결과 수입니다.
const SEARCH_RESULT_SIZE = 8;
// 기록하기·빠른 저장 목록이 카카오에서 한 쪽에 받는 수(카카오 최대 15, 최대 3쪽)입니다.
const PAGE_RESULT_SIZE = 15;

/** 카카오 SDK를 한 번만 불러옵니다. 불러오지 못하면 다음 호출 때 다시 시도합니다. */
export function loadMapSdk() {
  if (sdkPromise) return sdkPromise;
  const key = import.meta.env.VITE_KAKAO_MAP_APP_KEY?.trim();
  if (!key) return Promise.reject(new Error("카카오 지도 키가 등록되지 않았어요."));
  sdkPromise = new Promise<void>((resolve, reject) => {
    if (window.kakao?.maps) {
      window.kakao.maps.load(resolve);
      return;
    }
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services`;
    script.async = true;
    script.onload = () => window.kakao?.maps.load(resolve);
    script.onerror = () => {
      sdkPromise = undefined;
      script.remove();
      reject(new Error("등록한 지도 도메인으로 접속해 주세요. 현재 개발 주소는 localhost:5845입니다."));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

/**
 * 카카오 장소를 지역 없이 키워드로 찾아 첫 결과 몇 곳만 받습니다(내 지도 검색, 지역 이름으로 좌표 찾기).
 * 결과의 id(카카오 장소 ID)로 같은 장소를 구분합니다. 지금 위치 근처만 찾는 기록하기·빠른 저장은 nearbyKeywordPager를 씁니다.
 */
export async function searchKakaoPlaces(keyword: string): Promise<KakaoPlaceResult[]> {
  const { services } = await placesServices();
  return pagedSearch(services, (callback) =>
    new services.Places().keywordSearch(keyword, callback, { size: SEARCH_RESULT_SIZE }),
  ).next();
}

/**
 * 기록하기·빠른 저장의 가게 목록을 조금씩 이어 받는 넘김입니다(아래로 내리면 더 보기). next(count)는 다음 count곳을,
 * hasMore는 더 받을 가게가 남았는지를 알려 줍니다. 카카오가 검색 하나에 45곳(15곳 × 3쪽)까지만 주므로 그 뒤는 이름 검색으로 찾습니다.
 */
export type PlacePager = {
  next(count: number): Promise<KakaoPlaceResult[]>;
  readonly hasMore: boolean;
};

/** 카카오 장소 검색 한 갈래를 한 쪽씩 받습니다. 첫 next()가 검색을 시작하고, 그 뒤는 카카오 pagination.nextPage()로 넘깁니다. */
function pagedSearch(services: KakaoServices, start: (callback: KakaoPlacesCallback) => void) {
  let pagination: KakaoPagination | undefined;
  let hasStarted = false;
  let isDone = false;
  let pending: { resolve: (page: KakaoPlaceResult[]) => void; reject: (cause: Error) => void } | null = null;
  const callback: KakaoPlacesCallback = (results, status, page) => {
    const current = pending;
    pending = null;
    pagination = page;
    isDone = status !== services.Status.OK || !page?.hasNextPage;
    if (status === services.Status.OK) current?.resolve(results);
    else if (status === services.Status.ZERO_RESULT) current?.resolve([]);
    else current?.reject(new Error("장소 검색에 실패했어요. 잠시 후 다시 시도해 주세요."));
  };
  return {
    get hasMore() {
      return !isDone;
    },
    next(): Promise<KakaoPlaceResult[]> {
      if (isDone) return Promise.resolve([]);
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        if (hasStarted) pagination?.nextPage();
        else {
          hasStarted = true;
          start(callback);
        }
      });
    },
  };
}

type KakaoServices = NonNullable<Window["kakao"]>["maps"]["services"];

async function placesServices() {
  await loadMapSdk();
  const maps = window.kakao?.maps;
  const services = maps?.services;
  if (!maps || !services) throw new Error("카카오 장소 검색을 불러오지 못했어요.");
  return { maps, services };
}

/**
 * 지금 위치 radiusMeters 안의 카카오 장소를 이름·주소로 찾는 넘김입니다(기록하기 1단계 검색). 카카오가 정한 관련도 순서이고,
 * 받은 결과도 좌표로 한 번 더 걸러 반경 밖 가게를 뺍니다.
 */
export async function nearbyKeywordPager(keyword: string, center: Coordinates, radiusMeters: number) {
  const { maps, services } = await placesServices();
  const search = pagedSearch(services, (callback) =>
    new services.Places().keywordSearch(keyword, callback, {
      size: PAGE_RESULT_SIZE,
      location: new maps.LatLng(center.latitude, center.longitude),
      radius: radiusMeters,
    }),
  );
  return mergedPager([search], center, radiusMeters, false);
}

/** 카카오 장소 분류 코드: 음식점(FD6)·카페(CE7). 맛다공이 다루는 가게입니다. */
const EATERY_CATEGORY_CODES = ["FD6", "CE7"] as const;

/**
 * 검색어 없이 지금 위치 radiusMeters 안의 음식점·카페를 가까운 순으로 이어 받는 넘김입니다
 * (기록하기 1단계·빠른 저장의 검색 전 근처 목록, 보드 11-01·12-04). 두 분류를 따로 가까운 순으로 받아 하나로 합칩니다.
 */
export async function nearbyEateryPager(center: Coordinates, radiusMeters: number) {
  const { maps, services } = await placesServices();
  const searches = EATERY_CATEGORY_CODES.map((code) =>
    pagedSearch(services, (callback) =>
      new services.Places().categorySearch(code, callback, {
        location: new maps.LatLng(center.latitude, center.longitude),
        radius: radiusMeters,
        size: PAGE_RESULT_SIZE,
        sort: services.SortBy.DISTANCE,
      }),
    ),
  );
  return mergedPager(searches, center, radiusMeters, true);
}

/**
 * 여러 갈래 검색을 하나의 넘김으로 묶습니다. byDistance면 갈래마다 가까운 순인 결과를 앞에서부터 하나씩 비교해 섞어,
 * 더 받아도 이미 보여 준 줄 위로 가까운 가게가 끼어들지 않습니다. 반경 밖 가게와 겹치는 가게(같은 카카오 ID)는 뺍니다.
 */
function mergedPager(
  searches: ReturnType<typeof pagedSearch>[],
  center: Coordinates,
  radiusMeters: number,
  byDistance: boolean,
): PlacePager {
  const distanceOf = (place: KakaoPlaceResult) => distanceMeters(center, kakaoPlaceCoordinates(place));
  const buffers = searches.map(() => [] as KakaoPlaceResult[]);
  const seen = new Set<string>();
  return {
    get hasMore() {
      return buffers.some((buffer) => buffer.length > 0) || searches.some((search) => search.hasMore);
    },
    async next(count) {
      const picked: KakaoPlaceResult[] = [];
      while (picked.length < count) {
        // 비어 있는 갈래는 다음 쪽을 먼저 받아 와야 어느 갈래가 더 가까운지 비교할 수 있습니다.
        await Promise.all(
          searches.map(async (search, index) => {
            while (!buffers[index].length && search.hasMore) {
              const page = await search.next();
              buffers[index].push(...page.filter((place) => distanceOf(place) <= radiusMeters));
            }
          }),
        );
        let from = -1;
        buffers.forEach((buffer, index) => {
          if (!buffer.length) return;
          if (from < 0 || (byDistance && distanceOf(buffer[0]) < distanceOf(buffers[from][0]))) from = index;
        });
        if (from < 0) break;
        const place = buffers[from].shift()!;
        if (seen.has(place.id)) continue;
        seen.add(place.id);
        picked.push(place);
      }
      return picked;
    },
  };
}

/**
 * "서울특별시 마포구"처럼 지역 이름으로 그 지역의 가운데 좌표를 찾습니다(발견 지역 선택, 보드 05-02).
 * 카카오 주소 검색을 먼저 쓰고, 행정구역 이름이 바뀌어 주소로 못 찾으면 같은 이름의 장소 검색 첫 결과로 대신합니다. 못 찾으면 null입니다.
 */
export async function findRegionCenter(query: string): Promise<Coordinates | null> {
  await loadMapSdk();
  const services = window.kakao?.maps.services;
  if (!services) return null;
  const byAddress = await new Promise<Coordinates | null>((resolve) => {
    new services.Geocoder().addressSearch(query, (results, status) => {
      const first = status === services.Status.OK ? results[0] : undefined;
      resolve(first ? { latitude: Number(first.y), longitude: Number(first.x) } : null);
    });
  });
  if (byAddress) return byAddress;
  const [place] = await searchKakaoPlaces(query).catch(() => []);
  return place ? kakaoPlaceCoordinates(place) : null;
}

/**
 * 발견 제목·지역 버튼, 빠른 저장의 "현재 위치"에 쓸 동네 이름(예: 망원동)을 카카오 지도 SDK의 좌표→행정구역 변환으로 찾습니다.
 * 실패하면 빈 문자열입니다.
 */
export async function regionNameAt(position: Coordinates): Promise<string> {
  return (await regionAt(position)).name;
}

/**
 * 좌표의 동네 이름(name, 예: 망원동)과 시/도 이름(sido, 예: 서울특별시)입니다. 찾지 못하면 둘 다 빈 문자열입니다.
 * 지역 선택(보드 05-02)이 지금 보는 지역의 시/도를 미리 골라 둘 때 sido를 씁니다.
 */
export async function regionAt(position: Coordinates): Promise<{ name: string; sido: string }> {
  const empty = { name: "", sido: "" };
  try {
    await loadMapSdk();
    const services = window.kakao?.maps.services;
    if (!services) return empty;
    const geocoder = new services.Geocoder();
    return await new Promise((resolve) => {
      geocoder.coord2RegionCode(position.longitude, position.latitude, (result, status) => {
        if (status !== services.Status.OK) return resolve(empty);
        const region = result.find((item) => item.region_type === "H") ?? result[0];
        resolve({
          name: region?.region_3depth_name || region?.region_2depth_name || "",
          sido: region?.region_1depth_name ?? "",
        });
      });
    });
  } catch {
    return empty;
  }
}
