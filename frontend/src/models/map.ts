import type { Coordinates } from "../utils/geo";
import type { MapKind } from "./place";

/** 지도와 마커 안내가 공유하는 내 캐릭터 정보입니다. */
export type MapMe = { name: string; variant: number };
/** 지도 위 내 위치를 내 기본 캐릭터(프로필의 캐릭터 번호)로 보여 줄 값입니다. 프로필을 아직 못 받았으면 파란 점으로 둡니다(undefined). */
export function mapMeOf(profile: { nickname: string; avatarVariant: number } | null | undefined): MapMe | undefined {
  return profile ? { name: profile.nickname, variant: profile.avatarVariant } : undefined;
}
/** 같은 반경을 다시 골라도 맞추도록 요청 번호가 바뀔 때마다 한 번 적용합니다. */
export type RadiusView = { meters: number; requestId: number };
/** 요청 번호가 바뀔 때마다 지정한 좌표가 모두 보이도록 한 번 맞춥니다(발견 검색 결과 범위, 내 장소 모두 보기). */
export type FitRequest = { points: Coordinates[]; requestId: number };
/** 요청 번호가 바뀔 때마다 이 좌표를 가운데 두고 이 배율(카카오 level)로 한 번 옮깁니다(발견 지역 선택). */
export type CenterRequest = { center: Coordinates; level: number; requestId: number };
/** 지도에서 고른 장소입니다. 바뀌면 그 마커를 키우고 지도 가운데를 옮깁니다(묶음에 숨은 곳도 좌표로 옮김). */
export type MapFocus = { id: string } & Coordinates;

/**
 * 지도에 올리는 장소 마커 하나입니다(components/mapMarkers createPlaceMarker가 그림). 발견은 서버가 정한 핀(services/places
 * DiscoverPin), 내 지도는 서버 내 지도 핀(MyPin)의 갈래로 만듭니다.
 */
export type MapMarker = Coordinates & {
  id: string;
  /** 가게 이름(화면 읽기용 이름에 씀) */
  name: string;
  kind: MapKind;
  /** 맛객 핀 가운데 얼굴(구독·다른 맛객·내 기록). 사진이 없으면 avatar는 빈 문자열이고 관계별 기본 캐릭터를 그립니다. */
  face?: { name: string; avatar: string; avatarVariant: number };
  /** 믿고 가는 맛객의 기록이 있는 곳(별 표식) */
  trusted?: boolean;
  /** 나만 보는 내 기록(자물쇠 표식) */
  isPrivate?: boolean;
};
/** 넓게 볼 때 가까운 장소를 묶은 마커입니다(평균 위치와 수). */
export type MapCluster = Coordinates & { count: number };

/** 지도 컴포넌트의 공통 표시·범위 요청 계약입니다. */
export type MapCanvasProps = {
  /** 지도에 올릴 핀과 묶음 마커입니다. 서버가 배율에 맞춰 나눠 보낸 그대로 그립니다(발견·내 지도, 장소 모듈 MapPinGrid). */
  markers: MapMarker[];
  clusters: MapCluster[];
  onSelect: (placeId: string) => void;
  /** 지도가 멈출 때마다 보이는 범위와 배율을 알립니다. 사용자가 직접 움직였는지도 따로 전달합니다. */
  onBoundsChange?: (bounds: MapBounds, isFocusMove: boolean, isUserMove: boolean, zoomLevel: number) => void;
  onPositionChange?: (position: Coordinates) => void;
  /** 사용자가 내 위치 버튼으로 위치를 다시 확인하면 현재 장소 선택을 풉니다. */
  onManualLocate?: () => void;
  /**
   * 지도를 불러오지 못했는지 알립니다(지도 안에 안내와 "다시 불러오기"가 뜸). 지도 범위를 알아야 목록을 받는 화면(발견·내 지도)이
   * 목록 자리의 "불러오는 중"을 거두는 데 씁니다.
   */
  onLoadFailedChange?: (isFailed: boolean) => void;
  /** 상세 화면을 다녀와도 중심·배율을 유지할 지도 구분자입니다. */
  cameraKey?: "discover" | "mymap";
  /** 상세에서 되돌아온 경우에만 저장된 중심·배율을 불러옵니다. */
  restoreCamera?: boolean;
  /**
   * 내 위치를 처음 알았을 때 지도를 그곳으로 옮길지입니다(기본 true). 맛객 프로필 맛집 지도처럼 처음부터 다른 범위(fitRequest)를
   * 보여 줄 지도는 false로 둡니다. "내 위치" 버튼은 그대로 내 위치로 옮깁니다.
   */
  startsAtPosition?: boolean;
  /** 강조할 장소. 바뀌면 그 마커를 키우고 지도 중심을 옮깁니다(발견·내 지도의 카드 선택). */
  focused?: MapFocus | null;
  /** 내 위치를 가운데 두고 이 반경이 꼭 차게 지도를 맞춥니다(발견 화면의 반경 고르기). 그 뒤 확대·축소는 자유입니다. */
  radiusView?: RadiusView | null;
  /** 이 좌표들이 모두 보이게 한 번 맞춥니다(발견 검색 결과, 내 장소 모두 보기). 그 뒤 확대·축소·이동은 자유입니다. */
  fitRequest?: FitRequest | null;
  /** 이 지역으로 한 번 옮깁니다(발견 지역 선택, 보드 05-02). 그 뒤 확대·축소·이동은 자유입니다. */
  centerRequest?: CenterRequest | null;
  /** 내 위치를 파란 점 대신 내 캐릭터로 보여 줄 때 넘깁니다(발견·내 지도). */
  me?: MapMe;
};

/**
 * 지도 아래 목록의 정렬입니다: 기본 순서(발견 추천순 · 내 지도 내 기록 먼저) 또는 가까운순. 칩·두 칸 이름은 화면마다 다릅니다
 * (screens/discover/discoverModel DISCOVER_SORT_OPTIONS · screens/mymap/myMapModel MY_MAP_SORT_OPTIONS, 두 칸은 components/SortToggle).
 */
export type SortOrder = "priority" | "distance";
