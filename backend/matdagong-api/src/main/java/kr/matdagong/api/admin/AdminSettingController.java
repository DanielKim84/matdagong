package kr.matdagong.api.admin;

import static kr.matdagong.community.policy.PolicyModels.*;
import static kr.matdagong.community.subscription.SubscriptionModels.SubscriptionPlan;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import kr.matdagong.api.PolicyController;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.policy.PolicyDocuments;
import kr.matdagong.community.setting.OperationSettingsStore;
import kr.matdagong.community.subscription.SubscriptionPlanCatalog;
import kr.matdagong.community.tastetag.TagGroupLimits;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다공 관리자 "운영 설정" 화면(신고·피하고 싶은 조건 기준, 알림 보관, 운영자 정보, 구독 상품, 약관)과 "태그 관리"의 분류별 고를 수 있는
 * 수입니다. 값을 바꾸면 앱·서버가 모두 그 값을 씁니다(1분 안에, 여러 대 서버 기준). 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 */
@RestController
public class AdminSettingController {
    private final OperationSettingsStore settings;
    private final SubscriptionPlanCatalog plans;
    private final PolicyDocuments policies;
    private final TagGroupLimits limits;

    public AdminSettingController(
            OperationSettingsStore settings,
            SubscriptionPlanCatalog plans,
            PolicyDocuments policies,
            TagGroupLimits limits) {
        this.settings = settings;
        this.plans = plans;
        this.policies = policies;
        this.limits = limits;
    }

    /** 설정마다 뜻·범위·지금 값을 함께 줍니다(화면은 이 목록대로 칸을 그림). */
    @GetMapping("/api/v1/admin/settings")
    public SettingsView settings() {
        Map<OperationSetting, String> values = settings.all();
        List<SettingRow> rows = Arrays.stream(OperationSetting.values())
                .map(setting -> new SettingRow(
                        setting,
                        setting.group(),
                        setting.label(),
                        setting.description(),
                        setting.unit(),
                        setting.isNumber(),
                        setting.min(),
                        setting.max(),
                        values.get(setting)))
                .toList();
        return new SettingsView(rows, plans.all());
    }

    @PutMapping("/api/v1/admin/settings")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateSettings(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SettingsChange request) {
        if (request.values().isEmpty()) return;
        settings.update(new EnumMap<>(request.values()), AuthenticatedAccount.id(jwt));
    }

    @PutMapping("/api/v1/admin/subscription-plans/{termMonths}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updatePlan(
            @AuthenticationPrincipal Jwt jwt, @PathVariable int termMonths, @Valid @RequestBody PlanChange request) {
        plans.update(termMonths, request.priceAmt(), request.onSale(), AuthenticatedAccount.id(jwt));
    }

    @PutMapping("/api/v1/admin/taste-tag-groups/{group}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateTagGroup(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable TasteTagGroup group,
            @Valid @RequestBody TagGroupLimitChange request) {
        limits.update(group, request.profileMax(), request.recordMax(), AuthenticatedAccount.id(jwt));
    }

    @GetMapping("/api/v1/admin/policies/{type}")
    public PolicyEditor policy(@PathVariable String type) {
        return policies.editor(PolicyController.typeOf(type), PolicyController.moduleValues());
    }

    /** 새 판을 저장합니다. 앱은 곧바로 이 판을 봅니다. */
    @PostMapping("/api/v1/admin/policies/{type}")
    public PolicyVersion savePolicy(
            @AuthenticationPrincipal Jwt jwt, @PathVariable String type, @Valid @RequestBody PolicyDraft request) {
        return policies.save(
                PolicyController.typeOf(type), request, PolicyController.moduleValues(), AuthenticatedAccount.id(jwt));
    }

    /** 설정 한 줄입니다. number가 false면 글자 설정(운영자 정보)이고 max는 글자 수입니다. */
    public record SettingRow(
            OperationSetting key,
            OperationSetting.Group group,
            String label,
            String description,
            String unit,
            boolean number,
            int min,
            int max,
            String value) {}

    public record SettingsView(List<SettingRow> settings, List<SubscriptionPlan> plans) {}

    /** 바꿀 설정만 담습니다. */
    public record SettingsChange(@NotNull Map<OperationSetting, String> values) {}

    public record PlanChange(@NotNull Long priceAmt, @NotNull Boolean onSale) {}

    public record TagGroupLimitChange(@NotNull Integer profileMax, @NotNull Integer recordMax) {}
}
