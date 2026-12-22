package kr.matdagong.place.profile;

import java.util.Map;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;

/** 장소 모듈 테스트가 커뮤니티 운영 설정 대신 쓰는 값입니다. 처음 운영 설정 값(커뮤니티 V2__operation_settings.sql, 신뢰 값은 V2_5__taster_list_server_paging.sql)과 같습니다. */
public record TestOperationSettings(Map<OperationSetting, Integer> numbers) implements OperationSettings {
    public static TestOperationSettings standard() {
        return new TestOperationSettings(Map.of(
                OperationSetting.AVOID_MIN_TASTERS, 3,
                OperationSetting.AVOID_SHARE_NUMERATOR, 2,
                OperationSetting.AVOID_SHARE_DENOMINATOR, 3,
                OperationSetting.TRUST_EXPERIENCE_WEIGHT, 50,
                OperationSetting.TRUST_TAG_WEIGHT, 30,
                OperationSetting.TRUST_TASTE_WEIGHT, 20,
                OperationSetting.TRUST_MIN_SHARED_PLACES, 5,
                OperationSetting.TRUST_TRUSTED_PERCENT, 80,
                OperationSetting.TRUST_DIFFERENT_PERCENT, 10));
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
