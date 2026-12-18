package kr.matdagong.common.moderation;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 시각과 ID로 줄을 세우는 목록의 "더 보기" 위치입니다. 다공 관리자 목록(사진 말고 맛객 신고·이의 신청 등)과 앱 목록(알림함, 나를
 * 구독한 사람 — 앱 목록 한 묶음 자르기는 ListSlice)이 함께 씁니다. 앞 묶음 마지막 줄의 (시각, ID)를 "마이크로초|UUID" 문자열로
 * 주고받습니다. 쪽 번호 대신 위치를 쓰는 까닭은 처리하는 사이에(지우기·새 알림) 목록이 바뀌어도 자리가 밀리지 않게 하려는
 * 것입니다(2026-12-16 결정). 사진 목록은 종류까지 견주는 PhotoModeration.PhotoCursor를 씁니다.
 */
public record ListCursor(Instant at, UUID id) {
    /** 오래된 것부터 보는 목록의 첫 위치입니다. */
    public static final ListCursor OLDEST = new ListCursor(Instant.EPOCH, new UUID(0, 0));
    /** 최근 것부터 보는 목록의 첫 위치입니다. */
    public static final ListCursor NEWEST = new ListCursor(Instant.parse("9999-01-01T00:00:00Z"), new UUID(-1, -1));

    /** 비어 있으면 first를 돌려줍니다. 형식이 틀리면 400입니다. */
    public static ListCursor parseOr(String value, ListCursor first) {
        if (value == null || value.isBlank()) return first;
        try {
            String[] parts = value.split("\\|");
            Instant at = fromMicros(Long.parseLong(parts[0]));
            return new ListCursor(at, UUID.fromString(parts[1]));
        } catch (RuntimeException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "목록 위치를 확인해 주세요.");
        }
    }

    public String encode() {
        return micros(at) + "|" + id;
    }

    /** 위치 문자열의 시각 칸입니다. DB timestamptz가 마이크로초까지라 그보다 잘게 자르면 같은 줄을 다시 받습니다. */
    static long micros(Instant at) {
        return at.getEpochSecond() * 1_000_000 + at.getNano() / 1000;
    }

    static Instant fromMicros(long micros) {
        return Instant.ofEpochSecond(Math.floorDiv(micros, 1_000_000), Math.floorMod(micros, 1_000_000) * 1000);
    }

    /** JDBC에 넘길 시각입니다. */
    public OffsetDateTime atUtc() {
        return at.atOffset(ZoneOffset.UTC);
    }
}
