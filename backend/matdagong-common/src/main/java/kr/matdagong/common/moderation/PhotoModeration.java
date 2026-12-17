package kr.matdagong.common.moderation;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 사진 가리기(2026-12-16)에서 장소 모듈(기록·메뉴 사진)과 커뮤니티 모듈(프로필·배경 사진)이 함께 쓰는 자료형입니다.
 * 두 DB의 사진을 한 목록으로 합치므로(matdagong-api AdminPhotoController) 순서·커서 규칙을 여기 한곳에 둡니다.
 */
public final class PhotoModeration {
    private PhotoModeration() {}

    /**
     * 사진 종류입니다. 같은 시각에 올라온 사진끼리는 이 이름의 글자 순서로 줄 세우므로(SQL의 kind 문자열 비교와 같음) 이름을
     * 바꾸면 SQL의 종류 문자열과 admin_review_marks.seen_kind 값도 함께 바꿉니다.
     */
    public enum PhotoKind {
        AVATAR,
        COVER,
        MENU,
        RECORD
    }

    /** 가린 이유입니다. DB CHECK(block_reason)와 관리자 화면의 이유 목록이 같은 값을 씁니다. 기타는 메모가 있어야 합니다. */
    public enum PhotoBlockReason {
        ILLEGAL,
        ADVERTISING,
        COPYRIGHT,
        OTHER
    }

    /** 가린 사진의 처리 내용입니다. 사용자에게는 보이지 않고 관리자 "가린 사진" 목록에만 나옵니다. */
    public record PhotoBlock(PhotoBlockReason reason, String memo, UUID adminId, Instant blockedAt) {}

    /**
     * 관리자 사진 목록 한 장입니다. uploadedAt은 다른 사람에게 보이기 시작한 시각(기록 사진은 사진을 올린 시각과 기록을 처음
     * 공개한 시각 중 늦은 쪽)입니다. nickname·illegalReports는 커뮤니티 DB에서 채우므로 장소 모듈은 비워 둡니다.
     */
    public record ModeratedPhoto(
            PhotoKind kind,
            UUID id,
            UUID accountId,
            String nickname,
            String placeName,
            Instant uploadedAt,
            String url,
            int illegalReports,
            PhotoBlock block) {
        public ModeratedPhoto withAuthor(String nickname, int illegalReports) {
            return new ModeratedPhoto(kind, id, accountId, nickname, placeName, uploadedAt, url, illegalReports, block);
        }

        /** 새 사진 목록의 순서(올린 시각, 종류, ID) 위치입니다. */
        public PhotoCursor uploadedPosition() {
            return new PhotoCursor(uploadedAt, kind, id);
        }

        /** 가린 사진 목록의 순서(가린 시각 최신순, 종류, ID) 위치입니다. */
        public PhotoCursor blockedPosition() {
            return new PhotoCursor(block.blockedAt(), kind, id);
        }
    }

    /**
     * 목록의 한 위치(시각, 종류, ID)입니다. 다음 묶음 요청의 cursor와 "여기까지 다 봤어요" 표시에 씁니다. 화면에는 "초.마이크로초|종류|ID"
     * 문자열로 주고받습니다(DB timestamptz가 마이크로초까지라 그보다 잘게 자르면 같은 사진을 다시 받습니다).
     */
    public record PhotoCursor(Instant at, PhotoKind kind, UUID id) {
        public static PhotoCursor parse(String value) {
            try {
                String[] parts = value.split("\\|");
                Instant at = ListCursor.fromMicros(Long.parseLong(parts[0]));
                return new PhotoCursor(at, PhotoKind.valueOf(parts[1]), UUID.fromString(parts[2]));
            } catch (RuntimeException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "목록 위치를 확인해 주세요.");
            }
        }

        public String encode() {
            return ListCursor.micros(at) + "|" + kind.name() + "|" + id;
        }

        /** JDBC에 넘길 시각입니다. */
        public OffsetDateTime atUtc() {
            return at.atOffset(ZoneOffset.UTC);
        }
    }
}
