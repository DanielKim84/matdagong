package kr.matdagong.place.media;

import java.util.concurrent.TimeUnit;
import kr.matdagong.place.media.MediaModels.Photo;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** 사진 응답의 캐시 정책을 한곳에서 정합니다. */
final class MediaResponses {
    private static final long MAX_PRIVATE_CACHE_SECONDS = 3600;
    private static final long PUBLIC_CACHE_HOURS = 24;

    private MediaResponses() {}

    /**
     * 사진은 원격 DB에서 읽어 느리고 사진 ID마다 내용이 바뀌지 않으므로 브라우저가 들고 있게 합니다. 공개 사진은 하루,
     * 서명 주소로 연 비공개 사진은 서명이 만료되기 전까지만(최대 1시간) 둡니다. 둘 다 브라우저에만 두고(private) 공유 캐시에는
     * 두지 않아, 공개 범위를 바꾸거나 기록을 지운 뒤 다른 사람에게 퍼지지 않게 합니다.
     */
    static ResponseEntity<byte[]> photo(Photo photo, long signedSeconds) {
        CacheControl cache = signedSeconds > 0
                ? CacheControl.maxAge(Math.min(signedSeconds, MAX_PRIVATE_CACHE_SECONDS), TimeUnit.SECONDS)
                        .cachePrivate()
                : CacheControl.maxAge(PUBLIC_CACHE_HOURS, TimeUnit.HOURS).cachePrivate();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.mimeType()))
                .cacheControl(cache)
                .body(photo.bytes());
    }
}
