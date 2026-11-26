package kr.matdagong.community.profile;

import static kr.matdagong.community.profile.ProfileModels.*;

import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 프로필 사진과 배경 사진을 브라우저 img 태그에서 직접 읽을 수 있게 제공합니다.
 * img 태그는 토큰을 보낼 수 없으므로 인증 없이 열리며, 주소 형식은 ProfileMediaUrls가 만듭니다.
 * 사진은 원격 DB에서 읽어 느리므로 브라우저가 오래 들고 있게 합니다. 배경 사진은 바꾸면 새 사진 ID(새 주소)가 되고,
 * 프로필 사진 주소에는 바뀐 시각(?v=)이 붙어(ProfileMediaUrls.avatar) 바꾸면 주소가 달라지므로 오래 캐시해도 옛 사진이 남지 않습니다.
 */
@RestController
@RequestMapping("/media/profiles")
public class ProfileMediaController {
    private static final long CACHE_DAYS = 30;

    private final ProfileImageService images;

    public ProfileMediaController(ProfileImageService images) {
        this.images = images;
    }

    @GetMapping("/{accountId}/avatar")
    public ResponseEntity<byte[]> avatar(@PathVariable UUID accountId) {
        return images.findAvatar(accountId)
                .map(ProfileMediaController::image)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "등록된 프로필 이미지가 없습니다."));
    }

    @GetMapping("/{accountId}/covers/{photoId}")
    public ResponseEntity<byte[]> coverPhoto(@PathVariable UUID accountId, @PathVariable UUID photoId) {
        return images.findCoverPhoto(accountId, photoId)
                .map(ProfileMediaController::image)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "배경 사진을 찾을 수 없습니다."));
    }

    private static ResponseEntity<byte[]> image(ProfileImage image) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.mimeType()))
                .cacheControl(CacheControl.maxAge(CACHE_DAYS, TimeUnit.DAYS).cachePublic())
                .body(image.data());
    }
}
