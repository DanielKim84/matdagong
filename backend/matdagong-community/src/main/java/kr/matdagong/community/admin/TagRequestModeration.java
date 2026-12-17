package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.TagModerationModels.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.text.Texts;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestStatus;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestType;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "태그 요청" 화면입니다. 같은 종류·같은 이름(대소문자 무시)의 요청을 한 줄로 묶고, 묶음째 승인·거절합니다.
 * <ul>
 *   <li>승인: 관리자가 고른 분류(기본은 신청한 분류)로 태그 사전에 넣습니다. 이미 있는 이름이면 사전은 그대로 둡니다.
 *   <li>매장 이용 정보 제안(PLACE_INFO)은 늘 매장 이용(VISIT) 분류로 넣습니다. 쓰는 곳(visit_role)은 "둘 다"로 넣고 관리자가
 *       "태그 관리"에서 고칩니다.
 *   <li>거절: 적은 사유(선택)를 알림과 앱 "내 제안"에 보여 줍니다.
 * </ul>
 */
@Service
public class TagRequestModeration {
    private static final RowMapper<TagRequestRow> OPEN_MAPPER = (rs, row) -> {
        Map.Entry<TasteTagGroup, Map<TasteTagGroup, Integer>> groups = majorityGroup(rs, "groups");
        return new TagRequestRow(
                rs.getObject("group_id", UUID.class),
                TagRequestType.valueOf(rs.getString("request_type")),
                rs.getString("tag_name"),
                groups.getKey(),
                groups.getValue(),
                rs.getInt("requesters"),
                JdbcArrays.strings(rs, "reasons"),
                JdbcTimes.instant(rs, "requested_at"),
                rs.getBoolean("tag_exists"),
                TagRequestStatus.PENDING,
                null,
                null,
                null);
    };

    private static final RowMapper<TagRequestRow> DONE_MAPPER = (rs, row) -> new TagRequestRow(
            rs.getObject("group_id", UUID.class),
            TagRequestType.valueOf(rs.getString("request_type")),
            rs.getString("tag_name"),
            TasteTagGroup.valueOf(rs.getString("tag_group")),
            Map.of(),
            rs.getInt("requesters"),
            JdbcArrays.strings(rs, "reasons"),
            JdbcTimes.instant(rs, "requested_at"),
            false,
            TagRequestStatus.valueOf(rs.getString("request_st")),
            rs.getString("review_note"),
            rs.getObject("reviewer_id", UUID.class),
            JdbcTimes.instant(rs, "review_dt"));

    /** 기다리는 묶음입니다. 묶음 ID·이름은 먼저 온 요청의 것입니다. */
    private static final String OPEN_GROUPS =
            """
            SELECT (array_agg(request_id ORDER BY reg_dt, request_id))[1] AS group_id, request_type,
                   (array_agg(tag_name ORDER BY reg_dt, request_id))[1] AS tag_name,
                   array_agg(tag_group ORDER BY reg_dt, request_id) AS groups,
                   count(DISTINCT account_id) AS requesters,
                   array_agg(request_rsn ORDER BY reg_dt, request_id) FILTER (WHERE request_rsn IS NOT NULL) AS reasons,
                   min(reg_dt) AS requested_at,
                   EXISTS (SELECT 1 FROM taste_tags t WHERE lower(t.tag_name) = lower(min(r.tag_name))) AS tag_exists
            FROM taste_tag_requests r
            WHERE request_st = 'PENDING'
            GROUP BY request_type, lower(tag_name)
            """;

    /** 처리한 묶음입니다. 한 번에 처리한 요청은 검토 시각(트랜잭션 시작 시각)·관리자·결과가 같습니다. q로 태그 이름을 찾습니다. */
    private static final String DONE_GROUPS =
            """
            SELECT (array_agg(request_id ORDER BY reg_dt, request_id))[1] AS group_id, request_type,
                   (array_agg(tag_name ORDER BY reg_dt, request_id))[1] AS tag_name, min(tag_group) AS tag_group,
                   count(DISTINCT account_id) AS requesters,
                   array_agg(request_rsn ORDER BY reg_dt, request_id) FILTER (WHERE request_rsn IS NOT NULL) AS reasons,
                   min(reg_dt) AS requested_at, request_st, min(review_note) AS review_note, reviewer_id, review_dt
            FROM taste_tag_requests
            WHERE request_st = ? AND review_dt IS NOT NULL AND (?::text IS NULL OR tag_name ILIKE ? ESCAPE '\\')
            GROUP BY request_type, lower(tag_name), request_st, reviewer_id, review_dt
            """;

    private final JdbcTemplate jdbc;
    private final TasteTagDictionary dictionary;
    private final NotificationService notifications;

    public TagRequestModeration(
            @CommunityDatabase JdbcTemplate jdbc, TasteTagDictionary dictionary, NotificationService notifications) {
        this.jdbc = jdbc;
        this.dictionary = dictionary;
        this.notifications = notifications;
    }

    /** 기다리는 요청을 먼저 온 묶음부터 줍니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<TagRequestRow> open(ListCursor after, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + OPEN_GROUPS + ") g WHERE (requested_at, group_id) > (?, ?)"
                        + " ORDER BY requested_at, group_id LIMIT ?",
                OPEN_MAPPER,
                after.atUtc(),
                after.id(),
                limit);
    }

    /** 왼쪽 메뉴 수(CommunityAdminQueue.tagRequests)와 같은 셈입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countOpen() {
        return jdbc.queryForObject("SELECT count(*) FROM (" + OPEN_GROUPS + ") g", Integer.class);
    }

    /** 승인(APPROVED)·거절(REJECTED)한 묶음을 최근 처리한 것부터 줍니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<TagRequestRow> handled(TagRequestStatus status, ListCursor before, String query, int limit) {
        String pattern = pattern(query);
        return jdbc.query(
                "SELECT * FROM (" + DONE_GROUPS + ") g WHERE (review_dt, group_id) < (?, ?)"
                        + " ORDER BY review_dt DESC, group_id DESC LIMIT ?",
                DONE_MAPPER,
                status.name(),
                pattern,
                pattern,
                before.atUtc(),
                before.id(),
                limit);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countHandled(TagRequestStatus status, String query) {
        String pattern = pattern(query);
        return jdbc.queryForObject(
                "SELECT count(*) FROM (" + DONE_GROUPS + ") g", Integer.class, status.name(), pattern, pattern);
    }

    /**
     * groupId 묶음의 기다리는 요청을 모두 처리하고, 신청한 사람마다 알림을 보냅니다.
     *
     * @param tagGroup 승인할 때 넣을 분류입니다. 거절이면 쓰지 않습니다.
     * @param note 관리자가 남긴 안내(선택)입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void decide(UUID groupId, boolean approve, TasteTagGroup tagGroup, String note, UUID adminId) {
        String reviewNote = Texts.blankToNull(note);
        if (approve && tagGroup == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "넣을 분류를 골라 주세요.");
        }
        List<PendingRequest> requests = jdbc.query(
                """
                SELECT request_id, account_id, request_type, tag_name FROM taste_tag_requests
                WHERE request_st = 'PENDING' AND (request_type, lower(tag_name)) =
                      (SELECT request_type, lower(tag_name) FROM taste_tag_requests WHERE request_id = ?)
                ORDER BY reg_dt, request_id
                FOR UPDATE
                """,
                (rs, row) -> new PendingRequest(
                        rs.getObject("request_id", UUID.class),
                        rs.getObject("account_id", UUID.class),
                        TagRequestType.valueOf(rs.getString("request_type")),
                        rs.getString("tag_name")),
                groupId);
        if (requests.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 처리한 요청이에요.");

        String name = requests.getFirst().tagName();
        // 매장 이용 정보 제안은 늘 매장 이용 분류입니다.
        if (approve && requests.getFirst().type() == TagRequestType.PLACE_INFO) tagGroup = TasteTagGroup.VISIT;
        if (approve) dictionary.addIfMissing(name, tagGroup);

        jdbc.update(
                """
                UPDATE taste_tag_requests
                SET request_st = ?, reviewer_id = ?, review_note = ?, review_dt = now(),
                    tag_group = CASE WHEN ?::boolean THEN ?::varchar ELSE tag_group END
                WHERE request_id = ANY(?::uuid[])
                """,
                approve ? TagRequestStatus.APPROVED.name() : TagRequestStatus.REJECTED.name(),
                adminId,
                reviewNote,
                approve,
                approve ? tagGroup.name() : null,
                requests.stream().map(request -> request.requestId().toString()).toArray(String[]::new));
        for (PendingRequest request : requests) {
            notifications.tagRequestAnswered(request.accountId(), request.requestId(), name, approve, reviewNote);
        }
        AdminActionLogs.write(
                jdbc,
                adminId,
                approve ? "TAG_REQUEST_APPROVE" : "TAG_REQUEST_REJECT",
                "TAG_REQUEST",
                groupId,
                approve ? tagGroup.name() : null,
                name + " · " + requests.size() + "건");
    }

    private static String pattern(String query) {
        return query == null || query.isBlank() ? null : LikePatterns.contains(query.strip());
    }

    private record PendingRequest(UUID requestId, UUID accountId, TagRequestType type, String tagName) {}
}
