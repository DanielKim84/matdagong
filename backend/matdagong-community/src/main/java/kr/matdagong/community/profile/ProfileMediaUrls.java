package kr.matdagong.community.profile;

import java.util.List;
import java.util.UUID;

/**
 * 프로필 응답과 맛객·구독 응답이 같은 이미지 주소를 쓰도록 ProfileMediaController 경로를 한곳에서 만듭니다. 프로필 사진과
 * 배경 사진 모두 사진마다 번호가 있어 사진을 바꾸면 주소가 바뀝니다(오래 캐시해도 옛 사진이 남지 않음). 화면은 배경 사진 ID를
 * 주소에서 읽으므로(profileImages.ts) 형식을 바꿀 때 함께 고칩니다.
 */
public final class ProfileMediaUrls {
    private ProfileMediaUrls() {}

    /** 프로필 사진 주소입니다. photoId(user_profiles.profile_img_id)는 사진을 바꿀 때마다 새로 정합니다. */
    public static String avatar(UUID accountId, UUID photoId) {
        return "/media/profiles/%s/avatar/%s".formatted(accountId, photoId);
    }

    public static String coverPhoto(UUID accountId, UUID photoId) {
        return "/media/profiles/%s/covers/%s".formatted(accountId, photoId);
    }

    /** 배경 사진 ID 목록(sort_no 순)을 같은 순서의 주소 목록으로 바꿉니다. */
    public static List<String> coverPhotos(UUID accountId, List<UUID> photoIds) {
        return photoIds.stream().map(photoId -> coverPhoto(accountId, photoId)).toList();
    }
}
