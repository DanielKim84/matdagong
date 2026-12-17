package kr.matdagong.place.media;

import java.util.UUID;
import kr.matdagong.common.media.ImageResponses;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;

/**
 * 메뉴 사진을 기록 JSON과 분리해 브라우저가 필요할 때 가져오도록 제공합니다. 기록 사진(PlaceRecordPhotoController)과 같이
 * 주소를 아는 사람에게 그대로 돌려줍니다.
 */
@RestController
@RequestMapping("/media/" + PlaceMediaUrls.MENU_PHOTO)
public class PlaceMenuPhotoController {
    private final PlacePhotoService photos;

    public PlaceMenuPhotoController(PlacePhotoService photos) {
        this.photos = photos;
    }

    @GetMapping("/{menuId}")
    public ResponseEntity<byte[]> photo(@PathVariable UUID menuId, WebRequest request) {
        return ImageResponses.photo(
                request,
                menuId,
                photos.isMenuPhotoBlocked(menuId),
                () -> photos.findMenuPhoto(menuId)
                        .map(photo -> new ImageResponses.ImageData(photo.bytes(), photo.mimeType())),
                "메뉴 사진을 찾을 수 없어요.");
    }
}
