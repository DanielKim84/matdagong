package kr.matdagong.place.profile;

import java.util.EnumMap;
import java.util.Map;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;

/**
 * 장소 모듈 테스트가 커뮤니티 운영 설정 대신 쓰는 값입니다. 처음 운영 설정 값(커뮤니티 V2__operation_settings.sql, 신뢰 값은
 * V2_5__taster_list_server_paging.sql, 최근 본 곳 값은 V2_11__more_operation_settings.sql)과 같습니다.
 */
public record TestOperationSettings(Map<OperationSetting, Integer> numbers) implements OperationSettings {
    public static TestOperationSettings standard() {
        return new TestOperationSettings(Map.ofEntries(
                Map.entry(OperationSetting.AVOID_MIN_TASTERS, 3),
                Map.entry(OperationSetting.AVOID_SHARE_NUMERATOR, 2),
                Map.entry(OperationSetting.AVOID_SHARE_DENOMINATOR, 3),
                Map.entry(OperationSetting.TRUST_EXPERIENCE_WEIGHT, 50),
                Map.entry(OperationSetting.TRUST_TAG_WEIGHT, 30),
                Map.entry(OperationSetting.TRUST_TASTE_WEIGHT, 20),
                Map.entry(OperationSetting.TRUST_MIN_SHARED_PLACES, 5),
                Map.entry(OperationSetting.TRUST_TRUSTED_PERCENT, 80),
                Map.entry(OperationSetting.TRUST_DIFFERENT_PERCENT, 10),
                Map.entry(OperationSetting.RECENT_PLACE_KEEP_DAYS, 15),
                Map.entry(OperationSetting.RECENT_PLACE_MAX, 30)));
    }

    /** 처음 값에서 한 설정만 바꾼 값입니다(설정을 바꾸면 동작이 바뀌는지 보는 테스트). */
    public TestOperationSettings with(OperationSetting setting, int value) {
        Map<OperationSetting, Integer> changed = new EnumMap<>(numbers);
        changed.put(setting, value);
        return new TestOperationSettings(changed);
    }

    @Override
    public int number(OperationSetting setting) {
        return numbers.get(setting);
    }

    @Override
    public String text(OperationSetting setting) {
        return "";
    }
}
