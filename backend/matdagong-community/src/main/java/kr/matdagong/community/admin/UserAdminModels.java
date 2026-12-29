package kr.matdagong.community.admin;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.web.ApiErrors;

/**
 * 다공 관리자 "사용자 관리"·"사용자 현황" 응답입니다. 로그인 방법·이메일·막힌 범위 같은 공통 계정 정보는 관리자 화면이 공통 로그인
 * 서버(dagong-auth AdminAccountController)에서 따로 받아 합칩니다. 화면은 dagong-admin UsersView·StatsView가 읽습니다.
 */
public final class UserAdminModels {
    private UserAdminModels() {}

    /** 목록 위 칩입니다. ALL 전체, HIDDEN 신고로 가려진 맛객, BLOCKED 관리자가 막은 계정입니다. */
    public enum UserFilter {
        ALL,
        HIDDEN,
        BLOCKED
    }

    /** 목록 한 줄입니다. lastSeenAt은 앱을 쓴 기록이 아직 없으면 null입니다. */
    public record UserRow(
            UUID accountId,
            String nickname,
            String avatarUrl,
            Instant joinedAt,
            Instant lastSeenAt,
            boolean isHidden,
            boolean isBlocked) {}

    /**
     * 오른쪽 상세입니다. openReports는 남은 신고(확인 전 + 신고 맞음) 수, lastAppealStatus는 가장 최근 이의 신청 상태(PENDING ·
     * REJECTED · ACCEPTED, 없으면 null)입니다. publicRecords는 장소 DB 값이고, history(처리 내역 첫 묶음)는 장소 DB의 가린 사진까지
     * 합쳐야 해서 둘 다 api(matdagong-api AdminUserController)가 채웁니다. 처리 내역의 다음 묶음은
     * /api/v1/admin/users/{accountId}/history?cursor=로 받습니다.
     */
    public record UserDetail(
            UUID accountId,
            String nickname,
            String avatarUrl,
            Instant joinedAt,
            Instant lastSeenAt,
            String lastDevice,
            Instant hiddenAt,
            Instant blockedAt,
            int subscribers,
            int openReports,
            int appeals,
            String lastAppealStatus,
            int publicRecords,
            ListSlice<HistoryItem> history) {
        public UserDetail with(int publicRecords, ListSlice<HistoryItem> history) {
            return new UserDetail(
                    accountId,
                    nickname,
                    avatarUrl,
                    joinedAt,
                    lastSeenAt,
                    lastDevice,
                    hiddenAt,
                    blockedAt,
                    subscribers,
                    openReports,
                    appeals,
                    lastAppealStatus,
                    publicRecords,
                    history);
        }
    }

    /**
     * "처리 내역" 한 줄입니다. 화면이 type·action으로 문구를 만듭니다.
     * <ul>
     *   <li>REPORT: action KEEP(신고 맞음)·CLEAR(문제 없음), memo는 처리한 건수
     *   <li>BLOCK: action BLOCK·UNBLOCK, reason은 막은 범위(MATDAGONG·ALL), memo는 막은 이유
     *   <li>APPEAL: action ACCEPT·REJECT
     *   <li>PHOTO: action은 사진 종류(RECORD·MENU·AVATAR·COVER), reason은 가린 이유, memo는 메모
     *   <li>HIDE: 신고가 쌓여 자동으로 가려짐(adminId 없음)
     * </ul>
     */
    public record HistoryItem(String type, String action, String reason, String memo, UUID adminId, Instant at) {}

    /** 처리 내역 한 줄과 그 줄의 목록 위치입니다. 위치는 여러 출처(관리 기록·자동 가림·두 DB의 가린 사진)를 합쳐 줄 세울 때만 씁니다. */
    public record HistoryEntry(HistoryCursor position, HistoryItem item) {}

    /**
     * 처리 내역 "더 보기" 위치입니다(2026-12-22 점검 15번: 그동안 관리 기록 30줄·가린 사진 각 20장까지만 보여 줌). 처리 내역은 관리
     * 기록(LOG)·자동 가림(HIDE, 커뮤니티 DB)과 가린 사진(PHOTO_종류, 장소·커뮤니티 DB)을 합친 목록이라, 줄마다 (시각, 출처, ID)를
     * 주고 이 순서의 내림차순(최근 것부터)으로 줄 세웁니다. 같은 시각이면 출처 이름, 그다음 ID의 글자 순서(소문자 16진수 = PostgreSQL
     * uuid 바이트 순서)입니다. 사진 출처 이름은 "PHOTO_" + 종류라 사진끼리는 사진 목록 순서(PhotoCursor의 시각, 종류, ID)와 같습니다.
     *
     * <p>각 출처는 이 위치보다 뒤(오래된 쪽)인 줄만 묶음 크기+1줄까지 읽고, 합친 뒤 다시 줄 세워 한 묶음만 자릅니다
     * (matdagong-api AdminUserController.history). 다음 묶음은 그 묶음 마지막 줄의 위치에서 이어 읽으므로, 출처마다 읽는 양이 달라도
     * 빠지거나 두 번 나오는 줄이 없습니다. 화면에는 "출처|마이크로초|UUID" 문자열로 주고받습니다(시각·ID 칸은 ListCursor와 같음).
     */
    public record HistoryCursor(Instant at, String source, UUID id) {
        /** 처음 묶음 위치입니다. 출처 "Z"는 어떤 출처 이름보다 뒤라 아주 먼 미래의 모든 줄이 이 위치보다 앞입니다(곧 모든 줄을 읽음). */
        public static final HistoryCursor FIRST =
                new HistoryCursor(ListCursor.NEWEST.at(), "Z", ListCursor.NEWEST.id());

        public static final String LOG = "LOG";
        public static final String HIDE = "HIDE";
        private static final String PHOTO_PREFIX = "PHOTO_";
        private static final Set<String> SOURCES = Set.of(
                LOG,
                HIDE,
                photoSource(PhotoKind.AVATAR),
                photoSource(PhotoKind.COVER),
                photoSource(PhotoKind.MENU),
                photoSource(PhotoKind.RECORD));

        /** 최근 것부터의 순서입니다(위 설명의 (시각, 출처, ID) 내림차순). */
        public static final Comparator<HistoryEntry> LATEST_FIRST = Comparator.comparing(
                        (HistoryEntry entry) -> entry.position().at())
                .thenComparing(entry -> entry.position().source())
                .thenComparing(entry -> entry.position().id().toString())
                .reversed();

        /** 비어 있으면 처음 묶음입니다. 형식이 틀리면 400입니다. */
        public static HistoryCursor parseOr(String value) {
            if (value == null || value.isBlank()) return FIRST;
            int split = value.indexOf('|');
            String source = split < 0 ? "" : value.substring(0, split);
            if (!SOURCES.contains(source)) {
                throw ApiErrors.invalidCursor();
            }
            ListCursor rest = ListCursor.parseOr(value.substring(split + 1), ListCursor.NEWEST);
            return new HistoryCursor(rest.at(), source, rest.id());
        }

        public static String photoSource(PhotoKind kind) {
            return PHOTO_PREFIX + kind.name();
        }

        /** 가린 사진 한 장의 위치입니다(가린 시각, 사진 종류, 사진 ID). */
        public static HistoryCursor of(ModeratedPhoto photo) {
            return new HistoryCursor(photo.block().blockedAt(), photoSource(photo.kind()), photo.id());
        }

        public String encode() {
            return source + "|" + new ListCursor(at, id).encode();
        }

        /**
         * 출처 하나(LOG·HIDE)의 줄 가운데 이 위치보다 뒤인 줄을 (시각, ID) < 돌려준 값으로 거를 수 있는 위치입니다. 이 위치와 출처가
         * 같으면 그대로, 출처 이름이 이 위치보다 앞이면(같은 시각이라도 뒤에 옴) 같은 시각까지, 뒤면 그 시각 앞까지입니다. "같은 시각까지"는
         * DB 시각이 마이크로초까지라 1마이크로초 뒤의 가장 작은 ID 앞으로 나타냅니다.
         */
        public ListCursor before(String source) {
            int order = source.compareTo(this.source);
            if (order == 0) return new ListCursor(at, id);
            return order < 0
                    ? new ListCursor(at.plus(1, ChronoUnit.MICROS), new UUID(0, 0))
                    : new ListCursor(at, new UUID(0, 0));
        }

        /**
         * 가린 사진(두 종류를 한 SQL로 읽음) 가운데 이 위치보다 뒤인 사진을 사진 목록 순서 (가린 시각, 종류, ID) < 돌려준 값으로 거를 수
         * 있는 위치입니다. 이 위치가 사진이면 그대로, 사진 출처보다 앞 이름(HIDE·LOG)이면 같은 시각의 사진은 모두 앞이라 그 시각 앞까지,
         * 처음 묶음(Z)이면 그 시각까지입니다. 가장 작은 종류(AVATAR)·ID 앞은 곧 "그 시각 앞"이라는 뜻입니다.
         */
        public PhotoCursor photosBefore() {
            if (source.startsWith(PHOTO_PREFIX)) {
                return new PhotoCursor(at, PhotoKind.valueOf(source.substring(PHOTO_PREFIX.length())), id);
            }
            Instant bound = source.compareTo(PHOTO_PREFIX) < 0 ? at : at.plus(1, ChronoUnit.MICROS);
            return new PhotoCursor(bound, PhotoKind.AVATAR, new UUID(0, 0));
        }
    }

    /**
     * 사용자 현황 숫자입니다. 날짜는 한국 날짜이고, 기기·안 쓴 기간은 가입한 맛객 기준입니다. activeNowMinutes는 activeNow를 센 최근
     * 시간(분, 운영 설정)이고 signups의 날 수도 운영 설정을 따릅니다.
     */
    public record UserStats(
            int total,
            int joinedToday,
            int activeNow,
            int activeNowMinutes,
            int activeToday,
            int activeYesterdaySameTime,
            int inactiveOver30Days,
            Map<String, Integer> devices,
            List<DailyCount> signups,
            Map<String, Integer> inactivity) {}

    public record DailyCount(LocalDate day, int count) {}
}
