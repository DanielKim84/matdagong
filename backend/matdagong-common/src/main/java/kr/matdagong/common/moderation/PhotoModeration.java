package kr.matdagong.common.moderation;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.web.ApiErrors;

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
    public record PhotoBlock(PhotoBlockReason reason, String memo, UUID adminId, Instant blockedAt) {
        /**
         * 사진 목록 SQL의 block_reason·block_memo·blocked_by·blocked_at 칸을 읽습니다(장소 PlacePhotoModeration과 커뮤니티
         * ProfilePhotoModeration이 두 종류 사진을 이 이름의 칸으로 모음). 가리지 않은 사진이면 null입니다.
         */
        public static PhotoBlock from(ResultSet rs) throws SQLException {
            String reason = rs.getString("block_reason");
            if (reason == null) return null;
            return new PhotoBlock(
                    PhotoBlockReason.valueOf(reason),
                    rs.getString("block_memo"),
                    rs.getObject("blocked_by", UUID.class),
                    JdbcTimes.instant(rs, "blocked_at"));
        }
    }

    /**
     * 가린 사진 목록의 SQL 뒷부분입니다(가린 시각 최신순, 종류, ID). 두 DB 목록을 matdagong-api가 같은 순서로 합치므로 장소·커뮤니티가
     * 같은 글자를 씁니다. "WHERE"나 "AND" 뒤에 붙이고, ?는 PhotoCursor의 시각·종류·ID와 장 수입니다.
     */
    public static final String BLOCKED_BEFORE =
            "blocked_at IS NOT NULL AND (blocked_at, kind, id) < (?, ?, ?) ORDER BY blocked_at DESC, kind DESC, id DESC LIMIT ?";

    /** 올린 시각 최신순(종류, ID) 목록의 SQL 뒷부분입니다(맛객 신고 "이 맛객의 사진"). 쓰는 법은 {@link #BLOCKED_BEFORE}와 같습니다. */
    public static final String UPLOADED_BEFORE =
            "(uploaded_at, kind, id) < (?, ?, ?) ORDER BY uploaded_at DESC, kind DESC, id DESC LIMIT ?";

    /**
     * 관리자 사진 목록 한 장입니다. uploadedAt은 다른 사람에게 보이기 시작한 시각(기록 사진은 사진을 올린 시각과 기록을 처음
     * 공개한 시각 중 늦은 쪽)입니다. nickname·illegalReports는 커뮤니티 DB에서 채우므로 장소 모듈은 비워 둡니다. accountId는 그 둘을
     * 찾는 데만 쓰고 응답에는 싣지 않습니다(관리자 화면은 닉네임만 보여 줌).
     */
    public record ModeratedPhoto(
            PhotoKind kind,
            UUID id,
            @JsonIgnore UUID accountId,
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
     * 목록의 한 위치(시각, 종류, ID)입니다. 다음 묶음 요청의 cursor와 "여기까지 다 봤어요" 표시에 씁니다. 화면에는
     * "마이크로초|종류|ID" 문자열로 주고받습니다(시각은 1970년부터 센 마이크로초 정수 ListCursor.micros, DB timestamptz가 마이크로초까지라
     * 그보다 잘게 자르면 같은 사진을 다시 받습니다).
     */
    public record PhotoCursor(Instant at, PhotoKind kind, UUID id) {
        public static PhotoCursor parse(String value) {
            try {
                String[] parts = value.split("\\|");
                Instant at = ListCursor.fromMicros(Long.parseLong(parts[0]));
                return new PhotoCursor(at, PhotoKind.valueOf(parts[1]), UUID.fromString(parts[2]));
            } catch (RuntimeException exception) {
                throw ApiErrors.invalidCursor();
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
