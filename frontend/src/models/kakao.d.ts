/** 카카오 지도 SDK(window.kakao) 중 이 앱이 쓰는 부분만 적은 전역 타입입니다. */
export {};
declare global {
  interface MapCoordinate {
    getLat(): number;
    getLng(): number;
  }
  interface MapBounds {
    getSouthWest(): MapCoordinate;
    getNorthEast(): MapCoordinate;
    extend(position: MapCoordinate): void;
  }
  interface MapInstance {
    getCenter(): MapCoordinate;
    setCenter(position: MapCoordinate): void;
    setDraggable(value: boolean): void;
    setZoomable(value: boolean): void;
    relayout(): void;
    getBounds(): MapBounds;
    getLevel(): number;
    setLevel(level: number, options?: { animate?: boolean }): void;
    /** padding(px)은 위·오른쪽·아래·왼쪽 순서로, 그만큼 안쪽에 범위를 맞춥니다. */
    setBounds(
      bounds: MapBounds,
      paddingTop?: number,
      paddingRight?: number,
      paddingBottom?: number,
      paddingLeft?: number,
    ): void;
    panTo(position: MapCoordinate): void;
    panBy(dx: number, dy: number): void;
  }
  interface MapOverlay {
    setMap(map: MapInstance | null): void;
    setZIndex(zIndex: number): void;
  }
  /** Geocoder.coord2RegionCode 결과 한 줄. region_type은 "B"(법정동) 또는 "H"(행정동)입니다. */
  interface KakaoRegion {
    region_type: string;
    region_1depth_name: string;
    region_2depth_name: string;
    region_3depth_name: string;
  }
  /** Geocoder.addressSearch 결과 한 줄. x는 경도, y는 위도(문자열)입니다. */
  interface KakaoAddressResult {
    address_name: string;
    x: string;
    y: string;
  }
  interface KakaoGeocoder {
    addressSearch(query: string, callback: (result: KakaoAddressResult[], status: string) => void): void;
    coord2RegionCode(
      longitude: number,
      latitude: number,
      callback: (result: KakaoRegion[], status: string) => void,
    ): void;
  }
  interface KakaoPlaceResult {
    id: string;
    place_name: string;
    category_name: string;
    phone: string;
    address_name: string;
    road_address_name: string;
    x: string;
    y: string;
    place_url: string;
  }
  interface Kakao {
    maps: {
      load(callback: () => void): void;
      Map: new (
        element: HTMLElement,
        options: {
          center: MapCoordinate;
          level: number;
          draggable: boolean;
          zoomable: boolean;
        },
      ) => MapInstance;
      LatLng: new (latitude: number, longitude: number) => MapCoordinate;
      LatLngBounds: new (southWest?: MapCoordinate, northEast?: MapCoordinate) => MapBounds;
      CustomOverlay: new (options: {
        map: MapInstance;
        position: MapCoordinate;
        content: string | HTMLElement;
        yAnchor?: number;
        zIndex?: number;
      }) => MapOverlay;
      services: {
        Status: { OK: string; ZERO_RESULT: string };
        Places: new () => {
          keywordSearch(
            keyword: string,
            callback: KakaoPlacesCallback,
            /** category_group_code는 카카오 분류 코드 하나(FD6 음식점·CE7 카페)로 결과를 거릅니다. */
            /** bounds(사각형)를 주면 그 안의 가게만 찾습니다(발견 검색 끝 "맛객 기록 없는 가게": 지금 보이는 지도 안). */
            options?: {
              size?: number;
              location?: MapCoordinate;
              radius?: number;
              bounds?: MapBounds;
              category_group_code?: string;
            },
          ): void;
          categorySearch(
            categoryCode: string,
            callback: KakaoPlacesCallback,
            /** location·radius(원) 또는 bounds(사각형) 안에서 찾습니다. bounds를 주면 location·radius는 쓰지 않습니다. */
            options: { location?: MapCoordinate; radius?: number; bounds?: MapBounds; size?: number; sort?: string },
          ): void;
        };
        SortBy: { DISTANCE: string };
        Geocoder: new () => KakaoGeocoder;
      };
      event: {
        addListener(target: MapInstance, eventName: string, callback: () => void): void;
      };
    };
  }
  /** 장소 검색 결과의 다음 쪽 넘기기. nextPage()는 처음 넘긴 callback을 다음 쪽 결과로 다시 부릅니다(최대 3쪽). */
  type KakaoPagination = { hasNextPage: boolean; totalCount: number; nextPage(): void };
  type KakaoPlacesCallback = (results: KakaoPlaceResult[], status: string, pagination?: KakaoPagination) => void;
  interface Window {
    kakao?: Kakao;
  }
}
