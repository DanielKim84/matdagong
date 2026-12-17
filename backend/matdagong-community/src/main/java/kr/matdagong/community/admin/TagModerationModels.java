package kr.matdagong.community.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestStatus;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestType;
import kr.matdagong.community.tastetag.TasteTagModels.VisitRole;

/** 다공 관리자 "태그 요청"·"태그 관리" 화면의 자료형입니다(matdagong-api AdminTagController). */
public final class TagModerationModels {
    private TagModerationModels() {}

    /**
     * 태그 요청 한 줄입니다. 같은 종류·같은 이름(대소문자 무시)의 요청을 한 줄로 묶습니다. groupId는 묶음의 첫 요청 ID로, 처리
     * 요청(decision)이 이 값으로 묶음을 찾습니다.
     *
     * @param tagGroup 기다리는 요청이면 신청한 분류 중 가장 많은 것(같으면 먼저 신청한 것), 처리한 요청이면 들어간 분류입니다.
     * @param otherGroups 기다리는 요청 중 tagGroup과 다른 분류로 신청한 수입니다(시안 "1명은 '누구와·언제'로 신청").
     * @param reasons 적어 준 제안 이유(먼저 온 순서)입니다.
     * @param exists 이름이 이미 태그 사전에 있으면 true입니다(승인하면 사전은 그대로 두고 요청만 승인).
     */
    public record TagRequestRow(
            UUID groupId,
            TagRequestType requestType,
            String tagName,
            TasteTagGroup tagGroup,
            Map<TasteTagGroup, Integer> otherGroups,
            int requesters,
            List<String> reasons,
            Instant requestedAt,
            boolean exists,
            TagRequestStatus status,
            String reviewNote,
            UUID reviewerId,
            Instant reviewedAt) {}

    /**
     * 태그 관리 한 줄입니다. records는 장소 DB의 기록 수라 matdagong-api가 채웁니다(withRecords). 매장 이용 태그만 visitRole(쓰는 곳)과
     * pickOneKey(하나만 고르기 묶음, 없으면 null)가 있습니다.
     */
    public record DictionaryTag(
            int tagId,
            String name,
            TasteTagGroup tagGroup,
            VisitRole visitRole,
            String pickOneKey,
            boolean hidden,
            int profiles,
            int records) {
        public DictionaryTag withRecords(int count) {
            return new DictionaryTag(tagId, name, tagGroup, visitRole, pickOneKey, hidden, profiles, count);
        }
    }

    /**
     * 이름·분류를 바꾼 태그입니다. 장소 DB의 기록 태그(restaurant_record_tags, 매장 이용이면 restaurant_record_visit_conditions)를
     * 같은 값으로 맞출 때 씁니다.
     */
    public record ChangedTag(String oldName, String newName, TasteTagGroup tagGroup) {}

    /** 묶은 요청의 분류 배열에서 가장 많은 분류와 나머지 분류 수를 셉니다. 배열은 먼저 신청한 순서입니다. */
    static Map.Entry<TasteTagGroup, Map<TasteTagGroup, Integer>> majorityGroup(ResultSet rs, String column)
            throws SQLException {
        Map<TasteTagGroup, Integer> counts = new EnumMap<>(TasteTagGroup.class);
        List<TasteTagGroup> order = new ArrayList<>();
        for (String value : JdbcArrays.strings(rs, column)) {
            TasteTagGroup group = TasteTagGroup.valueOf(value);
            if (counts.merge(group, 1, Integer::sum) == 1) order.add(group);
        }
        TasteTagGroup top = order.getFirst();
        for (TasteTagGroup group : order) {
            if (counts.get(group) > counts.get(top)) top = group;
        }
        counts.remove(top);
        return Map.entry(top, counts);
    }
}
