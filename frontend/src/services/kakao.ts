/** 카카오 지도 SDK 불러오기와 카카오 장소 검색입니다. SDK는 한 번만 불러와 지도와 검색이 함께 씁니다. */
import { retryLaterMessage } from "../utils/errorMessage";
import { distanceMeters, kakaoPlaceCoordinates, type Coordinates } from "../utils/geo";

let sdkPromise: Promise<void> | undefined;

// 가게 목록(내 지도 장소 검색·기록하기·빠른 저장)이 카카오에서 한 쪽에 받는 수(카카오 최대 15, 최대 3쪽)입니다.
const PAGE_RESULT_SIZE = 15;
/** 카카오 장소 분류 코드: 음식점(FD6)·카페(CE7). 맛다공이 다루는 가게입니다. */
const EATERY_CATEGORY_CODES = ["FD6", "CE7"] as const;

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
      reject(new Error("등록한 지도 도메인으로 접속해 주세요. 지금 개발 주소는 localhost:5845예요."));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

/**
 * 키워드로 음식점·카페만 찾는 넘김입니다. 분류마다 카카오가 정한 관련도 순서이고 45곳(15곳 × 3쪽)까지입니다. 내 위치를 알면 함께
 * 넘겨 카카오가 거리를 담아 주게 합니다(순서는 관련도 그대로). within이 없으면 지역과 상관없이 찾고(내 지도 장소 검색, 보드 06-04),
 * 있으면 그 사각형 안만 찾습니다(발견 검색 끝 "맛객 기록 없는 가게": 발견 검색처럼 지금 보이는 지도 안에서만, 2026-12-22 사용자 지시).
 */
export async function eateryKeywordPager(
  keyword: string,
  center: Coordinates | null,
  within?: { south: number; west: number; north: number; east: number },
): Promise<PlacePager> {
  const { maps, services } = await placesServices();
  const location = center ? new maps.LatLng(center.latitude, center.longitude) : undefined;
  const bounds = within
    ? new maps.LatLngBounds(new maps.LatLng(within.south, within.west), new maps.LatLng(within.north, within.east))
    : undefined;
  return mergedPager(eateryKeywordSearches(services, keyword, { location, bounds }), { order: "alternate" });
}

/**
 * 키워드 검색을 음식점·카페 두 분류로 나눠 엽니다. 역·은행·병원 같은 장소가 가게 목록에 섞이지 않게 하려고, 카카오 검색 하나에
 * 분류를 하나만 줄 수 있어 분류마다 따로 찾습니다(mergedPager가 번갈아 섞음). 내 지도 장소 검색 · 발견 검색 끝 "맛객 기록 없는 가게" · 기록하기 이름 검색이 함께 씁니다.
 */
function eateryKeywordSearches(
  services: KakaoServices,
  keyword: string,
  options: { location?: MapCoordinate; radius?: number; bounds?: MapBounds },
) {
  return EATERY_CATEGORY_CODES.map((code) =>
    pagedSearch(services, (callback) =>
      new services.Places().keywordSearch(keyword, callback, {
        ...options,
        size: PAGE_RESULT_SIZE,
        category_group_code: code,
      }),
    ),
  );
}

/**
 * 기록하기·빠른 저장의 가게 목록을 조금씩 이어 받는 넘김입니다(아래로 내리면 더 보기). next(count)는 다음 count곳을,
 * hasMore는 더 받을 가게가 남았는지를 알려 줍니다. 카카오가 검색 하나에 45곳(15곳 × 3쪽)까지만 주므로 그 뒤는 이름 검색으로 찾습니다.
 */
export type PlacePager = {
  next(count: number): Promise<KakaoPlaceResult[]>;
  readonly hasMore: boolean;
};

/**
 * 카카오 장소 검색 한 갈래를 한 쪽씩 받습니다. 첫 next()가 검색을 시작하고, 그 뒤는 카카오 pagination.nextPage()로 넘깁니다.
 * total은 카카오가 알려 준 결과 수입니다(실제로 더 많아도 MAX_SEARCH_RESULTS에서 멈춤).
 */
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
    else current?.reject(new Error(retryLaterMessage("장소 검색에 실패했어요.")));
  };
  return {
    get hasMore() {
      return !isDone;
    },
    get total() {
      return pagination?.totalCount ?? 0;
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
 * 지금 위치 radiusMeters 안의 음식점·카페를 이름·주소로 찾는 넘김입니다(기록하기 1단계 검색). 카카오가 정한 관련도 순서이고,
 * 받은 결과도 좌표로 한 번 더 걸러 반경 밖 가게를 뺍니다.
 */
export async function nearbyKeywordPager(keyword: string, center: Coordinates, radiusMeters: number) {
  const { maps, services } = await placesServices();
  const location = new maps.LatLng(center.latitude, center.longitude);
  return mergedPager(eateryKeywordSearches(services, keyword, { location, radius: radiusMeters }), {
    order: "alternate",
    within: { center, radiusMeters },
  });
}

/**
 * 검색어 없이 지금 위치 radiusMeters 안의 음식점·카페를 가까운 순으로 이어 받는 넘김입니다
 * (기록하기 1단계·빠른 저장의 검색 전 근처 목록, 보드 11-01·12-04). 두 분류를 따로 가까운 순으로 받아 하나로 합칩니다.
 * 카카오 검색 한 번은 45곳까지만 주므로 가게가 많은 곳에서는 원 검색만으로 수백 m 안에서 끝납니다. 그래서 원 검색이 모자라면
 * 반경을 사각 칸으로 나눠 가까운 칸부터 더 찾아(categoryWithinRadius), 1km 끝까지 가까운 순으로 이어 받습니다.
 */
export async function nearbyEateryPager(center: Coordinates, radiusMeters: number) {
  const { maps, services } = await placesServices();
  const searches = EATERY_CATEGORY_CODES.map((code) =>
    categoryWithinRadius(maps, services, code, center, radiusMeters),
  );
  return mergedPager(searches, { order: "distance", within: { center, radiusMeters } });
}

/** 카카오 장소 검색 한 번이 줄 수 있는 최대 결과 수(15곳 × 3쪽)입니다. 카카오가 알려 주는 전체 수(totalCount)도 이 값에서 멈추므로, 이만큼이면 더 있을 수 있다고 봅니다. */
const MAX_SEARCH_RESULTS = 45;
/** 이보다 작은 칸은 더 나누지 않습니다(그 안에 45곳이 넘으면 가까운 45곳만 받고, 나머지는 이름 검색으로 찾음). */
const MIN_TILE_METERS = 60;
/** 위도 1도의 거리(m). 경도 1도는 여기에 cos(위도)를 곱합니다. 칸을 나누는 데만 쓰는 근사값입니다. */
const METERS_PER_LAT_DEGREE = 111_320;

/** 사각 칸(도 단위)과 지금 위치에서 칸까지 가장 가까운·먼 거리(m)입니다. */
type Tile = { south: number; west: number; north: number; east: number; near: number; far: number };

/**
 * 한 분류(code)의 가게를 지금 위치 radiusMeters 안에서 가까운 순으로 끝까지 이어 받는 갈래입니다(mergedPager가 두 분류를 섞음).
 * 1) 먼저 원 검색(가까운 순 45곳)을 그대로 넘깁니다. 결과가 45곳 이하면 그것이 전부입니다.
 * 2) 45곳을 채우면(더 있을 수 있음) 원 검색 마지막 가게 거리(covered) 안은 다 받은 것이라, 반경을 감싼 사각형을 4칸씩 나눠 그 바깥을 찾습니다.
 *    칸 하나가 45곳을 채우면 다시 4칸으로 나눕니다. 다음으로 보여 줄 가게보다 가까울 수 있는 칸(칸까지 거리가 더 짧은 칸)을
 *    모두 받아 본 뒤에만 그 가게를 넘겨, 더 받아도 이미 보여 준 줄 위로 더 가까운 가게가 끼어들지 않습니다.
 */
function categoryWithinRadius(
  maps: NonNullable<Window["kakao"]>["maps"],
  services: KakaoServices,
  code: string,
  center: Coordinates,
  radiusMeters: number,
) {
  const distanceOf = (place: KakaoPlaceResult) => distanceMeters(center, kakaoPlaceCoordinates(place));
  const metersPerLng = METERS_PER_LAT_DEGREE * Math.cos((center.latitude * Math.PI) / 180);
  const circle = pagedSearch(services, (callback) =>
    new services.Places().categorySearch(code, callback, {
      location: new maps.LatLng(center.latitude, center.longitude),
      radius: radiusMeters,
      size: PAGE_RESULT_SIZE,
      sort: services.SortBy.DISTANCE,
    }),
  );
  let phase: "circle" | "tiles" | "done" = "circle";
  let covered = 0;
  let tiles: Tile[] = [];
  const found: KakaoPlaceResult[] = [];

  /** 칸까지 가장 가까운 거리와 가장 먼 모서리 거리를 붙여 칸을 만듭니다. */
  function tileOf(south: number, west: number, north: number, east: number): Tile {
    const nearest = {
      latitude: Math.min(Math.max(center.latitude, south), north),
      longitude: Math.min(Math.max(center.longitude, west), east),
    };
    const far = Math.max(
      ...[south, north].flatMap((latitude) =>
        [west, east].map((longitude) => distanceMeters(center, { latitude, longitude })),
      ),
    );
    return { south, west, north, east, near: distanceMeters(center, nearest), far };
  }
  /** 칸을 4칸으로 나눕니다. 반경 밖이거나 원 검색으로 이미 다 받은 칸은 뺍니다. */
  function split(tile: Tile): Tile[] {
    const midLat = (tile.south + tile.north) / 2;
    const midLng = (tile.west + tile.east) / 2;
    return [
      tileOf(tile.south, tile.west, midLat, midLng),
      tileOf(tile.south, midLng, midLat, tile.east),
      tileOf(midLat, tile.west, tile.north, midLng),
      tileOf(midLat, midLng, tile.north, tile.east),
    ].filter((child) => child.near <= radiusMeters && child.far > covered);
  }
  function startTiles() {
    const latSpan = radiusMeters / METERS_PER_LAT_DEGREE;
    const lngSpan = radiusMeters / metersPerLng;
    const square = tileOf(
      center.latitude - latSpan,
      center.longitude - lngSpan,
      center.latitude + latSpan,
      center.longitude + lngSpan,
    );
    tiles = split(square);
    phase = "tiles";
  }
  /** 칸 하나를 찾습니다. 45곳을 채우면(작은 칸이 아니면) 4칸으로 나눠 다시 찾을 목록에 넣습니다. */
  async function fetchTile(tile: Tile) {
    const search = pagedSearch(services, (callback) =>
      new services.Places().categorySearch(code, callback, {
        bounds: new maps.LatLngBounds(new maps.LatLng(tile.south, tile.west), new maps.LatLng(tile.north, tile.east)),
        size: PAGE_RESULT_SIZE,
      }),
    );
    const first = await search.next();
    const heightMeters = (tile.north - tile.south) * METERS_PER_LAT_DEGREE;
    if (search.total >= MAX_SEARCH_RESULTS && heightMeters > MIN_TILE_METERS) {
      tiles.push(...split(tile));
      return;
    }
    const results = [...first];
    while (search.hasMore) results.push(...(await search.next()));
    found.push(...results.filter((place) => distanceOf(place) > covered && distanceOf(place) <= radiusMeters));
  }

  return {
    get hasMore() {
      return phase !== "done";
    },
    async next(): Promise<KakaoPlaceResult[]> {
      if (phase === "circle") {
        const page = await circle.next();
        if (page.length) covered = distanceOf(page[page.length - 1]);
        if (!circle.hasMore) {
          if (circle.total >= MAX_SEARCH_RESULTS) startTiles();
          else phase = "done";
        }
        if (page.length || phase === "done") return page;
      }
      while (phase === "tiles") {
        found.sort((left, right) => distanceOf(left) - distanceOf(right));
        const nearestTile = tiles.length ? Math.min(...tiles.map((tile) => tile.near)) : Infinity;
        const nextDistance = found.length ? distanceOf(found[0]) : Infinity;
        if (nearestTile <= nextDistance && tiles.length) {
          // 다음 가게보다 가까울 수 있는 칸을 한꺼번에 받습니다(모두 받아야 그 가게를 넘길 수 있음).
          const bound = Math.min(nextDistance, nearestTile + MIN_TILE_METERS);
          const due = tiles.filter((tile) => tile.near <= bound);
          tiles = tiles.filter((tile) => tile.near > bound);
          await Promise.all(due.map(fetchTile));
          continue;
        }
        if (!found.length) {
          phase = "done";
          return [];
        }
        // 남은 칸보다 가까운 가게만 넘깁니다.
        const page: KakaoPlaceResult[] = [];
        while (found.length && page.length < PAGE_RESULT_SIZE && distanceOf(found[0]) <= nearestTile) {
          page.push(found.shift()!);
        }
        if (page.length) return page;
      }
      return [];
    },
  };
}

/**
 * 여러 갈래 검색을 하나의 넘김으로 묶습니다. 겹치는 가게(같은 카카오 ID)는 뺍니다.
 * - order "distance": 갈래마다 가까운 순인 결과를 앞에서부터 하나씩 비교해 섞어, 더 받아도 이미 보여 준 줄 위로 가까운 가게가
 *   끼어들지 않습니다(근처 음식점·카페 목록).
 * - order "alternate": 갈래를 하나씩 번갈아 꺼냅니다(관련도 순 키워드 검색. 음식점만 45곳 먼저 나오고 카페가 뒤로 밀리지 않게).
 * within이 있으면 그 반경 밖 가게는 뺍니다.
 */
function mergedPager(
  searches: { readonly hasMore: boolean; next(): Promise<KakaoPlaceResult[]> }[],
  options: { order: "distance" | "alternate"; within?: { center: Coordinates; radiusMeters: number } },
): PlacePager {
  const { within } = options;
  const distanceOf = (place: KakaoPlaceResult) =>
    within ? distanceMeters(within.center, kakaoPlaceCoordinates(place)) : 0;
  const isInside = (place: KakaoPlaceResult) => !within || distanceOf(place) <= within.radiusMeters;
  const buffers = searches.map(() => [] as KakaoPlaceResult[]);
  const seen = new Set<string>();
  // alternate일 때 다음에 꺼낼 갈래입니다.
  let turn = 0;
  return {
    get hasMore() {
      return buffers.some((buffer) => buffer.length > 0) || searches.some((search) => search.hasMore);
    },
    async next(count) {
      const picked: KakaoPlaceResult[] = [];
      while (picked.length < count) {
        // 비어 있는 갈래는 다음 쪽을 먼저 받아 와야 어느 갈래에서 꺼낼지 정할 수 있습니다.
        await Promise.all(
          searches.map(async (search, index) => {
            while (!buffers[index].length && search.hasMore) {
              const page = await search.next();
              buffers[index].push(...page.filter(isInside));
            }
          }),
        );
        let from = -1;
        if (options.order === "distance") {
          buffers.forEach((buffer, index) => {
            if (buffer.length && (from < 0 || distanceOf(buffer[0]) < distanceOf(buffers[from][0]))) from = index;
          });
        } else {
          for (let step = 0; step < buffers.length && from < 0; step += 1) {
            const index = (turn + step) % buffers.length;
            if (buffers[index].length) from = index;
          }
          turn = (from + 1) % buffers.length;
        }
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
  const place = await firstKakaoPlace(query).catch(() => undefined);
  return place ? kakaoPlaceCoordinates(place) : null;
}

/** 키워드 장소 검색의 첫 결과 하나입니다(지역 이름을 주소로 못 찾았을 때 좌표를 대신 찾음). 분류는 거르지 않습니다. */
async function firstKakaoPlace(keyword: string): Promise<KakaoPlaceResult | undefined> {
  const { services } = await placesServices();
  const [first] = await pagedSearch(services, (callback) =>
    new services.Places().keywordSearch(keyword, callback, { size: 1 }),
  ).next();
  return first;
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
