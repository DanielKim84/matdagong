package kr.matdagong.common.media;

import java.util.concurrent.TimeUnit;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * 브라우저 img 태그가 여는 사진 응답(기록·메뉴 사진, 프로필·배경 사진)을 한 규칙으로 만듭니다.
 * 사진 주소는 모두 무작위 ID의 고정 주소이고 주소를 받은 사람이면 누구에게나 같은 사진을 돌려주므로(서명·만료 없음, 2026-12-11
 * 사용자 결정), 누가 어떤 사진 주소를 받는지는 그 주소를 담은 API 응답이 정합니다. 사진을 바꾸면 새 주소가 되므로(새 사진 ID,
 * 프로필 사진도 바꿀 때마다 새 번호) 원격 DB에서 다시 읽지 않도록 브라우저가 30일 들고 있게 합니다.
 */
public final class ImageResponses {
    private static final long CACHE_DAYS = 30;

    private ImageResponses() {}

    public static ResponseEntity<byte[]> image(byte[] data, String mimeType) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(mimeType))
                .cacheControl(CacheControl.maxAge(CACHE_DAYS, TimeUnit.DAYS).cachePublic())
                .body(data);
    }
}
