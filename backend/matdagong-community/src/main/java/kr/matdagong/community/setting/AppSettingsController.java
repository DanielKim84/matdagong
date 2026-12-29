package kr.matdagong.community.setting;

import kr.matdagong.common.setting.OperationSetting;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 앱 안내 문장 중 운영 설정 값으로 만드는 것입니다. 누구에게나 같은 공통 정보라 로그인 없이 읽습니다(공개 API). 숫자를 앱에 따로 적어 두면
 * 관리자가 "운영 설정"에서 기준을 바꿔도 안내가 옛 숫자로 남으므로 문장을 서버에서 만듭니다.
 */
@RestController
public class AppSettingsController {
    private final OperationSettingsStore settings;

    public AppSettingsController(OperationSettingsStore settings) {
        this.settings = settings;
    }

    @GetMapping("/api/v1/public/app-settings")
    public AppSettings appSettings() {
        return new AppSettings(
                avoidRuleText(),
                settings.text(OperationSetting.OPERATOR_NAME),
                settings.text(OperationSetting.CONTACT_EMAIL),
                settings.text(OperationSetting.PRIVACY_OFFICER));
    }

    /** 피하고 싶은 조건으로 맛집을 빼는 기준(장소 모듈 AvoidedPlaces)입니다. 맛집 상세·피하고 싶은 조건 편집이 보여 줍니다. */
    private String avoidRuleText() {
        int numerator = settings.number(OperationSetting.AVOID_SHARE_NUMERATOR);
        int denominator = settings.number(OperationSetting.AVOID_SHARE_DENOMINATOR);
        String share = numerator == denominator ? "모두" : denominator + "분의 " + numerator + " 이상이";
        return "맛객 " + settings.number(OperationSetting.AVOID_MIN_TASTERS) + "명 이상이 기록한 맛집에서 " + share
                + " 같은 조건을 고르면 지도와 목록에서 빼 드려요.";
    }

    /**
     * @param avoidRuleText 피하고 싶은 조건으로 맛집을 빼는 기준 안내입니다.
     * @param operatorName 운영자 상호(설정의 "사업자 정보"). 관리자 "운영 설정"에서 고치고, 약관 본문의 운영자 이름과 같은 값입니다.
     * @param contactEmail 문의 이메일(설정의 "사업자 정보"·"문의하기"). 비어 있으면 화면이 문의하기를 준비 중으로 둡니다.
     * @param privacyOfficer 개인정보 보호책임자(이름과 직책).
     */
    public record AppSettings(String avoidRuleText, String operatorName, String contactEmail, String privacyOfficer) {}
}
