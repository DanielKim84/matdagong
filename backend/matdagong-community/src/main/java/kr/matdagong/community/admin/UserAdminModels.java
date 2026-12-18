package kr.matdagong.community.admin;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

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
     * REJECTED · ACCEPTED, 없으면 null)입니다. publicRecords는 장소 DB 값이라 api가 채웁니다.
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
            List<HistoryItem> history) {
        public UserDetail with(int publicRecords, List<HistoryItem> history) {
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

    /** 사용자 현황 숫자입니다. 날짜는 한국 날짜이고, 기기·안 쓴 기간은 가입한 맛객 기준입니다. */
    public record UserStats(
            int total,
            int joinedToday,
            int activeNow,
            int activeToday,
            int activeYesterdaySameTime,
            int inactiveOver30Days,
            Map<String, Integer> devices,
            List<DailyCount> signups,
            Map<String, Integer> inactivity) {}

    public record DailyCount(LocalDate day, int count) {}
}
