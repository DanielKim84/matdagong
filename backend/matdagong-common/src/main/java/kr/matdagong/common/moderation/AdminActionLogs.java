package kr.matdagong.common.moderation;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 다공 관리자가 데이터를 바꾼 일을 그 DB의 admin_action_logs에 남깁니다. 장소 DB와 커뮤니티 DB에 같은 모양의 표가 있어(각 V1_1,
 * 대상 ID는 태그 번호도 담도록 글자) 바꾼 데이터와 같은 트랜잭션에서 씁니다.
 */
public final class AdminActionLogs {
    private AdminActionLogs() {}

    public static void write(
            JdbcTemplate jdbc,
            UUID adminId,
            String actionCode,
            String targetType,
            UUID targetId,
            String reason,
            String memo) {
        write(jdbc, adminId, actionCode, targetType, targetId.toString(), reason, memo);
    }

    public static void write(
            JdbcTemplate jdbc,
            UUID adminId,
            String actionCode,
            String targetType,
            String targetId,
            String reason,
            String memo) {
        jdbc.update(
                """
                INSERT INTO admin_action_logs (log_id, admin_id, action_cd, target_type, target_id, reason, memo)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID(),
                adminId,
                actionCode,
                targetType,
                targetId,
                reason,
                memo);
    }
}
