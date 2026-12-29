package kr.matdagong.community.setting;

import java.time.Duration;
import java.util.EnumMap;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.cache.CachedValue;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.community.CommunityDatabase;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 운영 설정(operation_settings)을 읽고 고칩니다. 신고 기준(ReportThresholds)·이의 재신청(TasterAppealService)·알림 보관
 * (NotificationService)·피하고 싶은 조건(장소 모듈 AvoidedPlaces)·맛객 신뢰와 분야(TasterQuery)·최근 본 곳 보관(장소 모듈
 * RecentPlaceService·MyPlaceService)·앱 사용 기록 보관(UserActivityRecorder)·사용자 현황 기준(UserAdministration)·약관
 * (PolicyDocuments)이 모두 여기서 값을 읽습니다. 값의 뜻과 범위는 OperationSetting 한 곳에 있습니다.
 */
@Service
public class OperationSettingsStore implements OperationSettings {
    private final JdbcTemplate jdbc;
    private final CachedValue<Map<OperationSetting, String>> values;

    public OperationSettingsStore(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.values = new CachedValue<>(this::load, Duration.ofMinutes(1));
    }

    @Override
    public int number(OperationSetting setting) {
        return Integer.parseInt(values.get().get(setting));
    }

    @Override
    public String text(OperationSetting setting) {
        return values.get().get(setting);
    }

    /** 모든 설정의 지금 값입니다(관리자 "운영 설정" 화면). */
    public Map<OperationSetting, String> all() {
        return values.get();
    }

    /** 보낸 설정만 바꿉니다. 모두 범위를 확인한 뒤 한 번에 저장하고, 바뀐 것마다 관리자 기록을 남깁니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void update(Map<OperationSetting, String> changes, UUID adminId) {
        Map<OperationSetting, String> current = load();
        Map<OperationSetting, String> cleaned = new EnumMap<>(OperationSetting.class);
        changes.forEach((setting, raw) -> cleaned.put(setting, validated(setting, raw)));
        requireOrder(
                cleaned,
                current,
                OperationSetting.REPORT_REVIEW_REPORTERS,
                OperationSetting.REPORT_HIDE_REPORTERS,
                false,
                "자동 가림 인원은 관리자 확인 인원보다 적을 수 없어요.");
        requireOrder(
                cleaned,
                current,
                OperationSetting.REPORT_ILLEGAL_PHOTO_REPORTERS,
                OperationSetting.REPORT_REVIEW_REPORTERS,
                false,
                "불법·음란 사진 확인 인원은 관리자 확인 인원보다 많을 수 없어요.");
        requireOrder(
                cleaned,
                current,
                OperationSetting.AVOID_SHARE_NUMERATOR,
                OperationSetting.AVOID_SHARE_DENOMINATOR,
                false,
                "비율의 분자는 분모보다 클 수 없어요.");
        requireOrder(
                cleaned,
                current,
                OperationSetting.TRUST_DIFFERENT_PERCENT,
                OperationSetting.TRUST_TRUSTED_PERCENT,
                true,
                "'입맛 다름' 기준은 '믿고 가는 맛객' 기준보다 낮아야 해요.");
        cleaned.forEach((setting, value) -> {
            if (value.equals(current.get(setting))) return;
            jdbc.update(
                    "UPDATE operation_settings SET setting_value = ?, updated_dt = now(), updated_by = ? WHERE setting_key = ?",
                    value,
                    adminId,
                    setting.name());
            AdminActionLogs.write(
                    jdbc,
                    adminId,
                    "SETTING_CHANGE",
                    "SETTING",
                    setting.name(),
                    null,
                    current.get(setting) + " → " + value);
        });
        values.invalidate();
    }

    /**
     * 두 설정 중 하나라도 바꿀 때, 바꾼 뒤 값으로 low가 high보다 크지 않은지(strict면 작은지) 확인합니다. 바꾸지 않은 쪽은 지금 값으로
     * 봅니다.
     */
    private static void requireOrder(
            Map<OperationSetting, String> cleaned,
            Map<OperationSetting, String> current,
            OperationSetting low,
            OperationSetting high,
            boolean strict,
            String message) {
        if (!cleaned.containsKey(low) && !cleaned.containsKey(high)) return;
        int lowValue = Integer.parseInt(cleaned.getOrDefault(low, current.get(low)));
        int highValue = Integer.parseInt(cleaned.getOrDefault(high, current.get(high)));
        if (strict ? lowValue >= highValue : lowValue > highValue) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        }
    }

    private static String validated(OperationSetting setting, String raw) {
        String value = raw == null ? "" : raw.trim();
        if (setting.isNumber()) {
            int number;
            try {
                number = Integer.parseInt(value);
            } catch (NumberFormatException exception) {
                throw outOfRange(setting);
            }
            if (number < setting.min() || number > setting.max()) throw outOfRange(setting);
            return String.valueOf(number);
        }
        if (value.length() > setting.max()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "'" + setting.label() + "'은 " + setting.max() + "자까지 쓸 수 있어요.");
        }
        return value;
    }

    private static ResponseStatusException outOfRange(OperationSetting setting) {
        return new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "'" + setting.label() + "'은 " + setting.min() + "부터 " + setting.max() + "까지 숫자로 적어 주세요.");
    }

    /** 표와 OperationSetting이 어긋나면(마이그레이션이 빠졌거나 열쇠를 지우고 행을 안 지움) 바로 알 수 있게 멈춥니다. */
    private Map<OperationSetting, String> load() {
        Map<OperationSetting, String> loaded = new EnumMap<>(OperationSetting.class);
        jdbc.query("SELECT setting_key, setting_value FROM operation_settings", rs -> {
            loaded.put(OperationSetting.valueOf(rs.getString("setting_key")), rs.getString("setting_value"));
        });
        for (OperationSetting setting : OperationSetting.values()) {
            if (!loaded.containsKey(setting)) {
                throw new IllegalStateException("operation_settings에 " + setting + " 값이 없어요.");
            }
        }
        return Map.copyOf(loaded);
    }
}
