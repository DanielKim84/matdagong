package kr.matdagong.community.profile;

import java.util.UUID;
import kr.matdagong.common.media.ImageResponses;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;

/**
 * 프로필 사진과 배경 사진을 브라우저 img 태그에서 직접 읽을 수 있게 제공합니다.
 * img 태그는 토큰을 보낼 수 없으므로 인증 없이 열리며, 주소 형식은 ProfileMediaUrls가 만듭니다. 응답·캐시 규칙은 기록 사진과 같습니다
 * (ImageResponses). 관리자가 가린 사진은 같은 주소에서 "가려진 사진" 이미지를 돌려줍니다.
 */
@RestController
@RequestMapping("/media/profiles")
public class ProfileMediaController {
    private final ProfileImageService images;

    public ProfileMediaController(ProfileImageService images) {
        this.images = images;
    }

    @GetMapping("/{accountId}/avatar/{photoId}")
    public ResponseEntity<byte[]> avatar(@PathVariable UUID accountId, @PathVariable UUID photoId, WebRequest request) {
        return ImageResponses.photo(
                request,
                photoId,
                images.isAvatarBlocked(accountId, photoId),
                () -> images.findAvatar(accountId, photoId)
                        .map(image -> new ImageResponses.ImageData(image.data(), image.mimeType())),
                "등록된 프로필 이미지가 없어요.");
    }

    @GetMapping("/{accountId}/covers/{photoId}")
    public ResponseEntity<byte[]> coverPhoto(
            @PathVariable UUID accountId, @PathVariable UUID photoId, WebRequest request) {
        return ImageResponses.photo(
                request,
                photoId,
                images.isCoverPhotoBlocked(accountId, photoId),
                () -> images.findCoverPhoto(accountId, photoId)
                        .map(image -> new ImageResponses.ImageData(image.data(), image.mimeType())),
                "배경 사진을 찾을 수 없어요.");
    }
}
