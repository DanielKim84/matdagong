package kr.matdagong.community.activity;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.CommunityDatabase;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 맛객이 앱을 쓴 시각·기기를 남깁니다(관리자 사용자 현황·사용자 관리의 "마지막 사용"). 맛다공 서버가 로그인한 요청을 처리한 뒤
 * 부르지만(api UserActivityFilter), 요청마다 DB에 쓰지 않도록 한 사람당 {@link #WRITE_INTERVAL_MS}에 한 번만 씁니다. 날이 바뀌면
 * 간격 안이어도 바로 써서 "오늘 쓴 사람"에 빠지지 않게 합니다. 날짜는 한국 시간입니다(관리자 화면의 "오늘"과 같음). 날별 기록을 들고
 * 있는 날 수는 관리자 "운영 설정"에서 정합니다(ACTIVITY_KEEP_DAYS, 처음 90일).
 */
@Service
public class UserActivityRecorder {
    /**
     * 한 사람의 기록을 다시 쓰기까지의 간격입니다. "지금 쓰는 사람"으로 세는 시간(운영 설정 STATS_ACTIVE_NOW_MINUTES, 2분부터)보다 짧아야
     * 하므로, 이 간격을 늘리면 그 설정의 가장 작은 값도 함께 올립니다.
     */
    static final long WRITE_INTERVAL_MS = 60_000;

    /** 기억해 둔 마지막 쓴 시각이 이만큼 쌓이면 오래된 것을 정리합니다. */
    private static final int CLEANUP_SIZE = 10_000;

    private final JdbcTemplate jdbc;
    private final OperationSettings settings;
    private final Clock clock;
    private final Map<UUID, Written> lastWritten = new ConcurrentHashMap<>();

    @Autowired
    public UserActivityRecorder(@CommunityDatabase JdbcTemplate jdbc, OperationSettings settings) {
        this(jdbc, settings, Clock.systemUTC());
    }

    /** 시각을 정해 두는 테스트용입니다. */
    public UserActivityRecorder(JdbcTemplate jdbc, OperationSettings settings, Clock clock) {
        this.jdbc = jdbc;
        this.settings = settings;
        this.clock = clock;
    }

    /** 기기 종류입니다. 화면 이름은 관리자 화면이 정합니다(안드로이드·아이폰·PC 웹). */
    public enum DeviceKind {
        ANDROID,
        IOS,
        PC;

        /** 브라우저 정보(User-Agent)로 나눕니다. 아이패드도 아이폰으로 셉니다. 모르면 PC입니다. */
        public static DeviceKind fromUserAgent(String userAgent) {
            String text = userAgent == null ? "" : userAgent.toLowerCase(Locale.ROOT);
            if (text.contains("android")) return ANDROID;
            if (text.contains("iphone") || text.contains("ipad") || text.contains("ipod")) return IOS;
            return PC;
        }
    }

    /** 이 맛객이 지금 앱을 썼다고 남깁니다. 가입하지 않은 계정이면 아무것도 남지 않습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void record(UUID accountId, DeviceKind device) {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, KoreaTime.ZONE);
        Written previous = lastWritten.get(accountId);
        if (previous != null
                && previous.day().equals(today)
                && previous.device() == device
                && now.toEpochMilli() - previous.at() < WRITE_INTERVAL_MS) {
            return;
        }
        if (lastWritten.size() > CLEANUP_SIZE) {
            long limit = now.toEpochMilli() - WRITE_INTERVAL_MS;
            lastWritten.values().removeIf(written -> written.at() < limit);
        }
        lastWritten.put(accountId, new Written(now.toEpochMilli(), today, device));
        Timestamp at = Timestamp.from(now);
        jdbc.update(
                """
                INSERT INTO user_activity (account_id, last_seen_at, device_kind)
                SELECT account_id, ?, ? FROM user_profiles WHERE account_id = ?
                ON CONFLICT (account_id) DO UPDATE
                SET last_seen_at = EXCLUDED.last_seen_at, device_kind = EXCLUDED.device_kind
                """,
                at,
                device.name(),
                accountId);
        jdbc.update(
                """
                INSERT INTO user_daily_activity (activity_day, account_id, first_seen_at)
                SELECT ?, account_id, ? FROM user_profiles WHERE account_id = ?
                ON CONFLICT (activity_day, account_id) DO NOTHING
                """,
                today,
                at,
                accountId);
    }

    /** 보관 기간(운영 설정, 지울 때의 값)이 지난 날별 기록을 매일 새벽 지웁니다(알림 정리 NotificationService.deleteExpired 뒤). */
    @Scheduled(cron = "0 25 4 * * *", zone = KoreaTime.ZONE_NAME)
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void deleteOldDays() {
        jdbc.update(
                "DELETE FROM user_daily_activity WHERE activity_day < ?",
                LocalDate.now(clock.withZone(KoreaTime.ZONE))
                        .minusDays(settings.number(OperationSetting.ACTIVITY_KEEP_DAYS)));
    }

    private record Written(long at, LocalDate day, DeviceKind device) {}
}
