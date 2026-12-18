package kr.matdagong.community.tastetag;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.text.Texts;

/** 취향 태그 목록과 태그 추가 제안 API의 요청·응답 자료형입니다. */
public final class TasteTagModels {
    private TasteTagModels() {}

    /** 제안 종류입니다. TAG는 새 취향 태그, PLACE_INFO는 매장 이용 정보(방문 조건) 제안입니다. */
    public enum TagRequestType {
        TAG,
        PLACE_INFO
    }

    /** 제안 처리 상태입니다. DB의 request_st 값과 같습니다. */
    public enum TagRequestStatus {
        PENDING,
        APPROVED,
        REJECTED
    }

    /**
     * 매장 이용(VISIT) 태그의 역할입니다. DB taste_tags.visit_role 값과 같고, 화면 models/community.ts TasteTag.visitRole과 맞춥니다.
     * SEEK는 찾아가는 이유(발견 필터), AVOID는 피하는 이유(피하고 싶은 조건), BOTH는 사람마다 달라 두 곳 모두에 씁니다.
     */
    public enum VisitRole {
        SEEK,
        AVOID,
        BOTH
    }

    /**
     * 태그 사전 한 줄입니다. 매장 이용 태그인지는 tagGroup == VISIT으로 구분하고, 매장 이용 태그만 visitRole이 있습니다(그 밖은 null).
     * pickOneKey는 매장 이용 태그의 하나만 고르기 묶음(같은 값끼리 기록 하나에 하나만, 없으면 null, 화면 useRecordTaste)입니다.
     * hidden은 관리자가 숨긴 태그로, 화면은 새로 고르는 목록에서 빼되 이미 고른 태그와 기록의 태그 묶음에는 그대로 씁니다.
     */
    public record TasteTagView(
            String name, TasteTagGroup tagGroup, VisitRole visitRole, String pickOneKey, boolean hidden) {}

    /**
     * 분류 하나에서 고를 수 있는 수입니다(taste_tag_groups, TagGroupLimits). profileMax는 프로필 취향 태그(매장 이용은 피하고 싶은 조건)
     * 수, recordMax는 기록 한 건의 태그(매장 이용은 매장 이용 정보) 수입니다. 화면은 이 값으로 "1 / 5"를 그리고 막습니다.
     */
    public record TagGroupLimit(TasteTagGroup tagGroup, int profileMax, int recordMax) {}

    /** 태그 사전 응답입니다. groups는 분류 순서대로, tags는 분류 순서·분류 안 순서대로입니다. */
    public record TasteTagCatalog(List<TagGroupLimit> groups, List<TasteTagView> tags) {}

    /**
     * 태그·매장 이용 정보 제안입니다. 이름의 앞뒤·연속 공백과 공백뿐인 이유는 검증 전에 정리합니다. 이름 길이는
     * 화면 TasteTagRequestScreen과 같은 AppRules.TAG_NAME_MAX(shared/app-rules.json)입니다. 이유는 300자까지 받지만 화면(보드 17-04)은 100자까지만 받습니다.
     */
    public record TagRequest(
            @NotNull(message = "제안 종류를 선택해 주세요.") TagRequestType requestType,
            @NotBlank(message = "추가할 태그명을 입력해 주세요.")
                    @Size(max = AppRules.TAG_NAME_MAX, message = "태그명은 " + AppRules.TAG_NAME_MAX + "자 이하로 입력해 주세요.")
                    String name,
            @NotNull(message = "태그 분류를 선택해 주세요.") TasteTagGroup tagGroup,
            @Size(max = 300, message = "제안 이유는 300자 이하로 입력해 주세요.") String reason) {
        public TagRequest {
            name = TasteTagNames.clean(name);
            reason = Texts.blankToNull(reason);
        }
    }

    /**
     * 내 제안 한 줄입니다. 목록은 종류·이름·분류·상태를, 누르면 여는 자세히 보기(화면 TasteTagRequestScreen)는 제안 이유·
     * 검토 메모(관리자가 남긴 안내, 없으면 null)·제안 시각·검토 시각(검토 전이면 null)까지 보여 줍니다.
     */
    public record TagRequestView(
            UUID requestId,
            TagRequestType requestType,
            String tagName,
            TasteTagGroup tagGroup,
            TagRequestStatus status,
            String reason,
            String reviewNote,
            Instant requestedAt,
            Instant reviewedAt) {}
}
