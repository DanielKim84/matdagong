package kr.matdagong.place.media;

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
 * 기록 사진은 브라우저 img 태그가 토큰 없이 직접 읽습니다. 주소(PlaceMediaUrls)를 아는 사람에게 사진을 그대로 돌려주고,
 * 누가 볼 수 있는지는 주소를 담은 장소 응답이 정합니다.
 */
@RestController
@RequestMapping("/media/" + PlaceMediaUrls.RECORD_PHOTO)
public class PlaceRecordPhotoController {
    private final PlacePhotoService photos;

    public PlaceRecordPhotoController(PlacePhotoService photos) {
        this.photos = photos;
    }

    @GetMapping("/{photoId}")
    public ResponseEntity<byte[]> photo(@PathVariable UUID photoId) {
        return photos.findPhoto(photoId)
                .map(photo -> ImageResponses.image(photo.bytes(), photo.mimeType()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "사진을 찾을 수 없어요."));
    }
}
