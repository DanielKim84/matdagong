package kr.matdagong.common.module;

import kr.matdagong.common.setting.OperationSetting;

/**
 * 운영 설정 값(커뮤니티 DB operation_settings)을 읽습니다. 커뮤니티 모듈이 구현하고(OperationSettingsStore), 장소 모듈은 이
 * 인터페이스만 압니다(피하고 싶은 조건 기준, AvoidedPlaces). 관리자가 "운영 설정"에서 고치면 잠시 뒤 바로 쓰입니다.
 */
public interface OperationSettings {
    /** 숫자 설정의 지금 값입니다. */
    int number(OperationSetting setting);

    /** 글자 설정(운영자 정보)의 지금 값입니다. 비어 있을 수 있습니다. */
    String text(OperationSetting setting);
}
