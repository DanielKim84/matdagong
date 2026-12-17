package kr.matdagong.common.media;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.server.ResponseStatusException;

/**
 * 브라우저 img 태그가 여는 사진 응답(기록·메뉴 사진, 프로필·배경 사진)을 한 규칙으로 만듭니다.
 * 사진 주소는 모두 무작위 ID의 고정 주소이고 주소를 받은 사람이면 누구에게나 같은 사진을 돌려주므로(서명·만료 없음, 2026-12-11
 * 사용자 결정), 누가 어떤 사진 주소를 받는지는 그 주소를 담은 API 응답이 정합니다.
 *
 * <p>관리자가 가린 사진(2026-12-16)은 같은 주소에서 원본 대신 "가려진 사진" 이미지를 돌려줍니다. 그래서 브라우저가 사진을 오래 들고
 * 있으면 가린 뒤에도 원본이 보이므로 1시간만 들고 있게 하고, 그 뒤에는 ETag(사진 ID + 가림 여부)로 바뀌었는지만 묻습니다. 바뀌지
 * 않았으면 사진 바이트를 원격 DB에서 다시 읽지 않고 304로 답합니다.
 */
public final class ImageResponses {
    private static final CacheControl CACHE =
            CacheControl.maxAge(1, TimeUnit.HOURS).cachePublic();
    private static final byte[] BLOCKED_PHOTO = readBlockedPhoto();

    private ImageResponses() {}

    /** 사진 바이트와 형식입니다. */
    public record ImageData(byte[] bytes, String mimeType) {}

    /**
     * 사진 주소 하나의 응답입니다. blocked가 비어 있으면 그런 사진이 없는 것이라 404입니다. 브라우저가 가진 사진(If-None-Match)이
     * 지금 상태와 같으면 loader를 부르지 않고 304로 답합니다.
     */
    public static ResponseEntity<byte[]> photo(
            WebRequest request,
            UUID photoId,
            Optional<Boolean> blocked,
            Supplier<Optional<ImageData>> loader,
            String notFoundMessage) {
        if (blocked.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, notFoundMessage);
        boolean isBlocked = blocked.get();
        String etag = "\"" + photoId + (isBlocked ? "-blocked" : "") + "\"";
        if (request.checkNotModified(etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .cacheControl(CACHE)
                    .build();
        }
        ImageData image = isBlocked
                ? new ImageData(BLOCKED_PHOTO, MediaType.IMAGE_PNG_VALUE)
                : loader.get().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, notFoundMessage));
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.mimeType()))
                .eTag(etag)
                .cacheControl(CACHE)
                .body(image.bytes());
    }

    /** 관리자 화면이 가린 사진의 원본을 볼 때 씁니다(관리자 API, 토큰 필요). 브라우저가 들고 있지 않게 합니다. */
    public static ResponseEntity<byte[]> original(ImageData image) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.mimeType()))
                .cacheControl(CacheControl.noStore())
                .body(image.bytes());
    }

    private static byte[] readBlockedPhoto() {
        try (InputStream input = ImageResponses.class.getResourceAsStream("blocked-photo.png")) {
            if (input == null) throw new IllegalStateException("blocked-photo.png를 찾지 못했어요.");
            return input.readAllBytes();
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }
}
