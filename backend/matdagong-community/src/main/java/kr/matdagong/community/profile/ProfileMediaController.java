package kr.matdagong.community.profile;

import java.util.UUID;
import kr.matdagong.common.media.ImageResponses;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 프로필 사진과 배경 사진을 브라우저 img 태그에서 직접 읽을 수 있게 제공합니다.
 * img 태그는 토큰을 보낼 수 없으므로 인증 없이 열리며, 주소 형식은 ProfileMediaUrls가 만듭니다. 응답·캐시 규칙은 기록 사진과 같습니다
 * (ImageResponses). 배경 사진은 바꾸면 새 사진 ID(새 주소)가 되고, 프로필 사진 주소에는 바뀐 시각(?v=)이 붙어(ProfileMediaUrls.avatar)
 * 바꾸면 주소가 달라지므로 오래 캐시해도 옛 사진이 남지 않습니다.
 */
@RestController
@RequestMapping("/media/profiles")
public class ProfileMediaController {
    private final ProfileImageService images;

    public ProfileMediaController(ProfileImageService images) {
        this.images = images;
    }

    @GetMapping("/{accountId}/avatar")
    public ResponseEntity<byte[]> avatar(@PathVariable UUID accountId) {
        return images.findAvatar(accountId)
                .map(image -> ImageResponses.image(image.data(), image.mimeType()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "등록된 프로필 이미지가 없어요."));
    }

    @GetMapping("/{accountId}/covers/{photoId}")
    public ResponseEntity<byte[]> coverPhoto(@PathVariable UUID accountId, @PathVariable UUID photoId) {
        return images.findCoverPhoto(accountId, photoId)
                .map(image -> ImageResponses.image(image.data(), image.mimeType()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "배경 사진을 찾을 수 없어요."));
    }
}
