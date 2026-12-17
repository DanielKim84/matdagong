package kr.matdagong.community.policy;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** 이용약관·개인정보 처리방침(policy_documents)의 요청·응답 자료형입니다. */
public final class PolicyModels {
    private PolicyModels() {}

    /** 문서 종류입니다. 주소에서는 소문자(terms·privacy)로 씁니다(앱 #policy/terms와 같은 이름). */
    public enum PolicyType {
        TERMS,
        PRIVACY;

        /** 주소의 문서 이름을 enum으로 바꿉니다. 모르는 이름이면 null입니다. */
        public static PolicyType fromPath(String value) {
            return switch (value) {
                case "terms" -> TERMS;
                case "privacy" -> PRIVACY;
                default -> null;
            };
        }
    }

    /**
     * 앱이 그리는 문서입니다. body의 {{…}} 자리는 운영 설정 값으로 바꾼 뒤입니다. body 줄의 뜻: "## "는 조항 제목, "- "는 목록, 나머지는
     * 문단(앱 screens/me/PolicyScreen이 같은 규칙으로 그림).
     *
     * @param effectiveLabel 시행일 글자입니다(정하지 않았으면 "정식 출시일").
     */
    public record PolicyView(
            PolicyType docType,
            int versionNo,
            String title,
            String summary,
            String body,
            String effectiveLabel,
            boolean draft) {}

    /** 관리자 화면의 판 하나입니다. body는 {{…}}를 바꾸기 전 그대로입니다. */
    public record PolicyVersion(
            PolicyType docType,
            int versionNo,
            String title,
            String summary,
            String body,
            LocalDate effectiveDate,
            boolean draft,
            Instant registeredAt,
            UUID registeredBy) {}

    /** 본문에 쓸 수 있는 {{이름}}과 지금 들어가는 값입니다(관리자 화면 안내). */
    public record Placeholder(String name, String value) {}

    /** 관리자 "운영 설정" 약관 칸: 가장 높은 판, 지난 판들(새것부터), 쓸 수 있는 자리입니다. */
    public record PolicyEditor(PolicyVersion latest, List<PolicyVersion> versions, List<Placeholder> placeholders) {}

    /** 새 판 저장 요청입니다. */
    public record PolicyDraft(
            @NotBlank(message = "문서 이름을 적어 주세요.") @Size(max = 40, message = "문서 이름은 40자까지 쓸 수 있어요.") String title,
            @NotBlank(message = "한 줄 안내를 적어 주세요.") @Size(max = 200, message = "한 줄 안내는 200자까지 쓸 수 있어요.") String summary,
            @NotBlank(message = "본문을 적어 주세요.") @Size(max = 50_000, message = "본문이 너무 길어요.") String body,
            LocalDate effectiveDate,
            @NotNull Boolean draft) {}
}
