/** 좌표 자료형과 거리 계산, 지금 위치 한 번 받기, 카카오 장소 결과의 좌표·주소입니다. */
export type Coordinates = { latitude: number; longitude: number };
/** 지도 사각형 범위(위도·경도)입니다. 지도 경계·서버에 보내는 범위·카카오 검색 범위가 모두 이 모양입니다. */
export type GeoBounds = { south: number; west: number; north: number; east: number };

const EARTH_RADIUS_METERS = 6_371_000;
/** 위도 1도의 거리(m)입니다. 경도 1도는 여기에 cos(위도)를 곱합니다(반경 범위·카카오 칸 나누기에 쓰는 근사값). */
export const METERS_PER_LAT_DEGREE = 111_320;

/** 두 좌표 사이의 지표면 거리(m)를 하버사인 공식으로 계산합니다. */
export function distanceMeters(from: Coordinates, to: Coordinates): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

/** center를 가운데 두고 meters 반경이 꼭 들어오는 지도 범위입니다. 지도 이동과 반경별 결과 미리보기가 함께 씁니다. */
export function boundsForRadius(center: Coordinates, meters: number): GeoBounds {
  const latitudeDelta = meters / METERS_PER_LAT_DEGREE;
  const longitudeDelta = meters / (METERS_PER_LAT_DEGREE * Math.cos((center.latitude * Math.PI) / 180));
  return {
    south: center.latitude - latitudeDelta,
    west: center.longitude - longitudeDelta,
    north: center.latitude + latitudeDelta,
    east: center.longitude + longitudeDelta,
  };
}

/** 지도·맛객 탭처럼 위치를 자주 묻는 곳은 5분 안에 얻은 위치면 다시 묻지 않습니다. */
export const RECENT_POSITION_MS = 5 * 60_000;

/** 위치 권한이 꺼져 있어 위치를 못 받은 실패입니다(시간 초과·신호 없음과 나눠 안내하려고 따로 둠, hooks/useCurrentLocation). */
export class LocationDeniedError extends Error {}

/** 위치 권한을 켜는 곳 안내입니다(권한을 한 번 거부하면 브라우저가 다시 묻지 않아 설정에서 켜야 함). */
export const LOCATION_PERMISSION_GUIDE =
  "브라우저 주소창 왼쪽의 자물쇠(휴대폰은 설정 › 앱 › 위치)에서 위치를 허용해 주세요.";

/**
 * 지금 기기 위치를 한 번 받습니다. 대략의 위치로 충분해 빠른 응답을 고르고(10초까지 기다림),
 * maximumAge(기본 1분) 안에 얻은 위치면 그대로 씁니다. 권한이 꺼져 있으면 LocationDeniedError로, 그 밖의 실패는 Error로 알립니다.
 */
export function currentPosition(maximumAge = 60_000): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("이 기기에서는 현재 위치를 확인할 수 없어요."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) =>
        reject(
          error.code === error.PERMISSION_DENIED
            ? new LocationDeniedError("위치 권한이 꺼져 있어요.")
            : new Error("현재 위치를 확인하지 못했어요."),
        ),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge },
    );
  });
}

/** 카카오 장소 검색 결과는 좌표를 문자열(x=경도, y=위도)로 돌려줍니다. */
export function kakaoPlaceCoordinates(place: KakaoPlaceResult): Coordinates {
  return { latitude: Number(place.y), longitude: Number(place.x) };
}

/** 카카오 장소 결과에서 보여 줄 주소입니다. 도로명 주소가 없으면 지번 주소를 씁니다. */
export function kakaoPlaceAddress(place: KakaoPlaceResult): string {
  return place.road_address_name || place.address_name;
}

/** 위치 권한 상태입니다. 브라우저가 권한 확인을 지원하지 않으면 "unknown"입니다. */
export type LocationPermission = "granted" | "prompt" | "denied" | "unknown";

/**
 * 위치 권한 상태를 알려 주고, 사용자가 설정에서 바꾸면 다시 알려 줍니다. 돌려준 함수로 그만 듣습니다.
 * 발견의 위치 권한 없음 안내(보드 18-01)와, 권한이 켜지면 바로 내 위치를 잡는 useMyLocation이 함께 씁니다.
 */
export function watchLocationPermission(onChange: (permission: LocationPermission) => void): () => void {
  let status: PermissionStatus | null = null;
  let isActive = true;
  const notify = () => status && onChange(status.state as LocationPermission);
  if (!navigator.permissions?.query) {
    onChange("unknown");
    return () => undefined;
  }
  navigator.permissions
    .query({ name: "geolocation" })
    .then((result) => {
      if (!isActive) return;
      status = result;
      notify();
      result.addEventListener("change", notify);
    })
    .catch(() => isActive && onChange("unknown"));
  return () => {
    isActive = false;
    status?.removeEventListener("change", notify);
  };
}
