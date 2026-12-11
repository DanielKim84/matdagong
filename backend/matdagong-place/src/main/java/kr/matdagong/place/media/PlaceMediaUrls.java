package kr.matdagong.place.media;

import java.util.UUID;

/**
 * 기록·메뉴 사진 주소(/media/{종류}/{ID})를 만듭니다. 공개·나만 보기 기록 모두 같은 고정 주소이고, 사진 ID가 무작위 UUID라
 * 주소를 받은 사람만 열 수 있습니다(2026-12-11 사용자 결정: 맛집 사진은 서명 주소로 지킬 만큼 민감하지 않아 서명·만료를 없앰).
 * 누가 볼 수 있는지는 사진 주소를 담은 장소 응답을 줄 때(PlaceViewLoader) 정하고, 사진 요청은 그 주소의 사진을 그대로 돌려줍니다.
 * 프로필 사진 주소(커뮤니티 ProfileMediaUrls)와 같은 방식입니다.
 */
public final class PlaceMediaUrls {
    public static final String RECORD_PHOTO = "place-record-photos";
    public static final String MENU_PHOTO = "place-menu-photos";

    private PlaceMediaUrls() {}

    public static String recordPhoto(UUID photoId) {
        return "/media/%s/%s".formatted(RECORD_PHOTO, photoId);
    }

    public static String menuPhoto(UUID menuId) {
        return "/media/%s/%s".formatted(MENU_PHOTO, menuId);
    }
}
