package kr.matdagong.community.policy;

import static kr.matdagong.community.policy.PolicyModels.*;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.setting.OperationSettingsStore;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 이용약관·개인정보 처리방침입니다(2026-12-17 앱 코드에서 DB로 옮김). 관리자가 "운영 설정"에서 고치면 새 판을 더하고 앱은 가장 높은 판을
 * 봅니다. 본문의 숫자·운영자 정보는 직접 쓰지 않고 {{이름}} 자리로 두어, 운영 설정(OperationSetting.policyLabel)을 바꾸면 약관도
 * 함께 바뀝니다. 다른 모듈 값(방문 확인 거리)은 부르는 쪽이 extra로 넘깁니다(matdagong-api PolicyController).
 */
@Service
public class PolicyDocuments {
    /** 시행일 자리 이름입니다. 시행일을 정하지 않았으면 NOT_DECIDED가 들어갑니다. */
    static final String EFFECTIVE_DATE = "시행일";

    static final String NOT_DECIDED = "정식 출시일";
    /** 운영자 정보를 아직 넣지 않았을 때 약관에 보이는 글자입니다. */
    static final String NOT_READY = "(준비 중)";

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{\\{([^{}]+)}}");
    private static final DateTimeFormatter KOREAN_DATE = DateTimeFormatter.ofPattern("yyyy년 M월 d일");
    private static final String VERSION_COLUMNS = "version_no, title, summary, body, effective_date, is_draft, reg_dt";
    private static final RowMapper<PolicyVersion> VERSION_MAPPER = (rs, row) -> new PolicyVersion(
            rs.getInt("version_no"),
            rs.getString("title"),
            rs.getString("summary"),
            rs.getString("body"),
            rs.getObject("effective_date", LocalDate.class),
            rs.getBoolean("is_draft"),
            JdbcTimes.instant(rs, "reg_dt"));

    private final JdbcTemplate jdbc;
    private final OperationSettingsStore settings;

    public PolicyDocuments(@CommunityDatabase JdbcTemplate jdbc, OperationSettingsStore settings) {
        this.jdbc = jdbc;
        this.settings = settings;
    }

    /** 앱에 보일 가장 높은 판입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public PolicyView view(PolicyType type, Map<String, String> extra) {
        PolicyVersion latest = latest(type);
        Map<String, String> values = values(latest.effectiveDate(), extra);
        return new PolicyView(
                latest.title(),
                latest.summary(),
                fill(latest.body(), values),
                values.get(EFFECTIVE_DATE),
                latest.draft());
    }

    /** 관리자 화면: 가장 높은 판과 지난 판들, 쓸 수 있는 자리입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public PolicyEditor editor(PolicyType type, Map<String, String> extra) {
        List<PolicyVersion> versions = jdbc.query(
                "SELECT %s FROM policy_documents WHERE doc_type = ? ORDER BY version_no DESC"
                        .formatted(VERSION_COLUMNS),
                VERSION_MAPPER,
                type.name());
        List<Placeholder> placeholders = new ArrayList<>();
        values(versions.getFirst().effectiveDate(), extra)
                .forEach((name, value) -> placeholders.add(new Placeholder(name, value)));
        return new PolicyEditor(versions.getFirst(), versions, placeholders);
    }

    /** 새 판을 더합니다. 모르는 {{이름}}이 있으면 앱에 그대로 보이므로 받지 않습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public PolicyVersion save(PolicyType type, PolicyDraft draft, Map<String, String> extra, UUID adminId) {
        Map<String, String> values = values(draft.effectiveDate(), extra);
        Matcher matcher = PLACEHOLDER.matcher(draft.body());
        while (matcher.find()) {
            String name = matcher.group(1).trim();
            if (!values.containsKey(name)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "본문의 {{" + name + "}}은 쓸 수 없는 자리예요. 아래 목록의 이름만 써 주세요.");
            }
        }
        // 같은 문서를 두 관리자가 동시에 저장해도 판 번호가 겹치지 않게 문서 종류마다 잠급니다.
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> {}, "policy:" + type.name());
        Integer next = jdbc.queryForObject(
                "SELECT COALESCE(MAX(version_no), 0) + 1 FROM policy_documents WHERE doc_type = ?",
                Integer.class,
                type.name());
        jdbc.update(
                """
                INSERT INTO policy_documents (
                    doc_type, version_no, title, summary, body, effective_date, is_draft, reg_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                type.name(),
                next,
                draft.title().strip(),
                draft.summary().strip(),
                draft.body().strip(),
                draft.effectiveDate(),
                draft.draft(),
                adminId);
        AdminActionLogs.write(jdbc, adminId, "POLICY_SAVE", "POLICY", type.name(), null, "판 " + next);
        return latest(type);
    }

    private PolicyVersion latest(PolicyType type) {
        return jdbc.queryForObject(
                "SELECT %s FROM policy_documents WHERE doc_type = ? ORDER BY version_no DESC LIMIT 1"
                        .formatted(VERSION_COLUMNS),
                VERSION_MAPPER,
                type.name());
    }

    /** 본문에 쓸 수 있는 자리와 값입니다(운영 설정 → 다른 모듈 값 → 시행일 순). 비어 있는 운영자 정보는 "(준비 중)"입니다. */
    private Map<String, String> values(LocalDate effectiveDate, Map<String, String> extra) {
        Map<String, String> values = new LinkedHashMap<>();
        Map<OperationSetting, String> current = settings.all();
        for (OperationSetting setting : OperationSetting.values()) {
            if (setting.policyLabel() == null) continue;
            String value = current.get(setting);
            values.put(setting.policyLabel(), value.isBlank() ? NOT_READY : value);
        }
        values.putAll(extra);
        values.put(EFFECTIVE_DATE, effectiveDate == null ? NOT_DECIDED : effectiveDate.format(KOREAN_DATE));
        return values;
    }

    private static String fill(String body, Map<String, String> values) {
        Matcher matcher = PLACEHOLDER.matcher(body);
        StringBuilder filled = new StringBuilder();
        while (matcher.find()) {
            String value = values.getOrDefault(matcher.group(1).trim(), matcher.group());
            matcher.appendReplacement(filled, Matcher.quoteReplacement(value));
        }
        matcher.appendTail(filled);
        return filled.toString();
    }
}
