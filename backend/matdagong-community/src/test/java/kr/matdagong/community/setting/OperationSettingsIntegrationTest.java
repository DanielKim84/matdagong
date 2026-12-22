package kr.matdagong.community.setting;

import static kr.matdagong.community.policy.PolicyModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.policy.PolicyDocuments;
import kr.matdagong.community.subscription.SubscriptionModels.SubscriptionPlan;
import kr.matdagong.community.subscription.SubscriptionPlanCatalog;
import kr.matdagong.community.tastetag.TagGroupLimits;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 관리자 "운영 설정"이 바꾸는 값(운영 설정·구독 상품·약관·분류별 고를 수 있는 수)을 실제 스키마로 확인합니다. */
class OperationSettingsIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ADMIN = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final Map<String, String> MODULE_VALUES = Map.of("방문 확인 거리", "1km");

    private OperationSettingsStore settings;
    private SubscriptionPlanCatalog plans;
    private PolicyDocuments policies;
    private TagGroupLimits limits;

    @BeforeEach
    void setUp() {
        truncate("admin_action_logs");
        settings = new OperationSettingsStore(jdbc);
        plans = new SubscriptionPlanCatalog(jdbc);
        policies = new PolicyDocuments(jdbc, settings);
        limits = new TagGroupLimits(jdbc);
    }

    @Test
    void 운영_설정은_범위를_확인해_바꾸고_관리자_기록을_남긴다() {
        settings.update(Map.of(OperationSetting.APPEAL_RETRY_DAYS, " 7 "), ADMIN);

        assertThat(settings.number(OperationSetting.APPEAL_RETRY_DAYS)).isEqualTo(7);
        assertThat(jdbc.queryForObject(
                        "SELECT memo FROM admin_action_logs WHERE action_cd = 'SETTING_CHANGE'", String.class))
                .isEqualTo("15 → 7");
        assertStatus(
                () -> settings.update(Map.of(OperationSetting.NOTIFICATION_KEEP_DAYS, "0"), ADMIN),
                "'알림 보관'은 1부터 365까지 숫자로 적어 주세요.");
        assertStatus(
                () -> settings.update(Map.of(OperationSetting.REPORT_HIDE_REPORTERS, "2"), ADMIN),
                "자동 가림 인원은 관리자 확인 인원보다 적을 수 없어요.");
        assertStatus(
                () -> settings.update(Map.of(OperationSetting.AVOID_SHARE_NUMERATOR, "4"), ADMIN),
                "비율의 분자는 분모보다 클 수 없어요.");
        assertThat(settings.number(OperationSetting.REPORT_HIDE_REPORTERS)).isEqualTo(5);
        // 맛객 신뢰 기준(처음 값은 그동안 코드에 있던 값): 입맛 다름은 믿고 가는 맛객보다 낮아야 합니다.
        assertThat(settings.number(OperationSetting.TRUST_MIN_SHARED_PLACES)).isEqualTo(5);
        assertThat(settings.number(OperationSetting.TRUST_TRUSTED_PERCENT)).isEqualTo(80);
        assertStatus(
                () -> settings.update(Map.of(OperationSetting.TRUST_DIFFERENT_PERCENT, "80"), ADMIN),
                "'입맛 다름' 기준은 '믿고 가는 맛객' 기준보다 낮아야 해요.");
        assertThat(settings.number(OperationSetting.TRUST_DIFFERENT_PERCENT)).isEqualTo(10);
    }

    @Test
    void 약관은_운영_설정_값으로_채우고_비어_있는_운영자_정보는_준비_중으로_보인다() {
        settings.update(Map.of(OperationSetting.REPORT_HIDE_REPORTERS, "6"), ADMIN);

        PolicyView terms = policies.view(PolicyType.TERMS, MODULE_VALUES);

        assertThat(terms.body()).contains("6명").doesNotContain("{{");
        assertThat(terms.body()).contains("(준비 중)");
        assertThat(terms.effectiveLabel()).isEqualTo("정식 출시일");
        assertThat(terms.draft()).isTrue();
    }

    @Test
    void 약관을_고치면_새_판이_되고_모르는_자리는_받지_않는다() {
        PolicyVersion saved = policies.save(
                PolicyType.PRIVACY,
                new PolicyDraft("개인정보 처리방침", "한 줄 안내", "## 1. 목적\n{{운영자}}가 처리합니다.", LocalDate.of(2027, 1, 1), false),
                MODULE_VALUES,
                ADMIN);

        assertThat(saved.versionNo()).isEqualTo(2);
        PolicyView view = policies.view(PolicyType.PRIVACY, MODULE_VALUES);
        assertThat(view.body()).isEqualTo("## 1. 목적\n(준비 중)가 처리합니다.");
        assertThat(view.effectiveLabel()).isEqualTo("2027년 1월 1일");
        assertThat(policies.editor(PolicyType.PRIVACY, MODULE_VALUES).versions())
                .extracting(PolicyVersion::versionNo)
                .containsExactly(2, 1);
        assertStatus(
                () -> policies.save(
                        PolicyType.PRIVACY,
                        new PolicyDraft("개인정보 처리방침", "한 줄", "{{없는 값}}", null, true),
                        MODULE_VALUES,
                        ADMIN),
                "본문의 {{없는 값}}은 쓸 수 없는 자리예요. 아래 목록의 이름만 써 주세요.");
    }

    @Test
    void 구독_상품은_판매를_켠_것만_보이고_모두_끌_수는_없다() {
        assertThat(plans.onSale()).extracting(SubscriptionPlan::termMonths).containsExactly(1);

        plans.update(3, 9900, true, ADMIN);

        assertThat(plans.onSale())
                .containsExactly(new SubscriptionPlan(1, 0, true), new SubscriptionPlan(3, 9900, true));
        plans.update(3, 9900, false, ADMIN);
        assertThatThrownBy(() -> plans.update(1, 0, false, ADMIN))
                .isInstanceOfSatisfying(
                        ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
        assertStatus(() -> plans.update(1, -1, true, ADMIN), "가격은 0원부터 1,000,000원까지 정할 수 있어요.");
    }

    @Test
    void 분류별_고를_수_있는_수를_바꾼다() {
        limits.update(TasteTagGroup.MOOD, 3, 4, ADMIN);

        assertThat(limits.profileMax(TasteTagGroup.MOOD)).isEqualTo(3);
        assertThat(limits.recordMax(TasteTagGroup.MOOD)).isEqualTo(4);
        assertThat(limits.all()).hasSize(TasteTagGroup.values().length);
        assertStatus(() -> limits.update(TasteTagGroup.MOOD, 0, 4, ADMIN), "고를 수 있는 수는 1부터 30까지 정할 수 있어요.");
        limits.update(TasteTagGroup.MOOD, 10, 10, ADMIN);
    }

    private static void assertStatus(ThrowingCallable call, String reason) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
            assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(exception.getReason()).isEqualTo(reason);
        });
    }
}
