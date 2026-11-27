package kr.matdagong.place.kakao;

import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;

/**
 * 카카오 장소 검색에서 고른 가게 기본정보를 담아 오는 요청(빠른 저장·맛집 기록·가볼 곳 저장)입니다. 세 요청 record가 같은 칸을
 * 가지므로 카카오 확인 전 가게 정보(submittedPlace)를 여기서 한 번만 만듭니다. 화면은 services/places.ts의 kakaoPlaceBody·
 * placeRecordBody가 같은 칸 이름으로 보냅니다.
 */
public interface SubmittedPlaceRequest {
    String providerCode();

    String providerPlaceId();

    String placeName();

    String address();

    Double latitude();

    Double longitude();

    String providerPhone();

    String providerUrl();

    String roadAddress();

    String lotAddress();

    /** 카카오 확인 전, 요청 본문에 담겨 온 가게 기본정보입니다. 상세 주소는 카카오 장소 페이지 형식만 남깁니다. */
    default PlaceInfo submittedPlace() {
        return new PlaceInfo(
                placeName(),
                address(),
                latitude(),
                longitude(),
                providerPhone(),
                KakaoPlaceVerifier.safeUrl(providerUrl()),
                roadAddress(),
                lotAddress(),
                false);
    }
}
