package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.TagModerationModels.*;

import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.rules.AppRules;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.tastetag.TasteTagModels.VisitRole;
import kr.matdagong.community.tastetag.TasteTagNames;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "태그 관리" 화면의 태그 사전 편집입니다. 더하기·이름 바꾸기·분류 옮기기·순서 바꾸기·숨기기·지우기를 합니다.
 * <ul>
 *   <li>한 번이라도 쓴 태그(프로필·피하고 싶은 조건·기록)는 지우지 않고 숨깁니다. 숨긴 태그는 새로 고를 수 없고 붙어 있던 건
 *       그대로 남습니다(2026-12-16 사용자 결정).
 *   <li>매장 이용(VISIT) 태그도 같은 화면에서 고칩니다. 쓰는 곳(visit_role: 발견 필터·피하고 싶은 조건)과 하나만 고르기 짝
 *       (pick_one_key, 예: 주차 편리·주차 어려움)을 함께 정합니다. 앱 기록하기·발견 필터와 장소 모듈 기록 저장이 모두 이 사전을
 *       읽습니다(2026-12-17 사용자 지시로 코드에 적어 둔 목록을 없앰). 매장 이용 태그는 기록에 따로 저장돼 다른 분류와 오가지 않습니다.
 *   <li>기록 태그는 장소 DB에 이름·분류로 남아 있어, 이름·분류를 바꾸면 matdagong-api가 장소 DB도 같은 값으로 맞춥니다(ChangedTag).
 * </ul>
 * sort_order는 분류 시작값(taste_tag_groups.sort_order × 100) + 분류 안 순번(1~99)입니다(V2_1 taste_tags 설명).
 */
@Service
public class TasteTagDictionary {
    /** 분류 하나에 둘 수 있는 태그 수입니다. 분류 시작값이 100씩 떨어져 있어 순번은 99까지입니다. */
    static final int MAX_TAGS_PER_GROUP = 99;

    private static final int MAX_NAME_LENGTH = AppRules.TAG_NAME_MAX;

    private final JdbcTemplate jdbc;

    public TasteTagDictionary(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 모든 태그를 분류·순서대로 줍니다. profiles는 프로필 취향 태그와 피하고 싶은 조건으로 고른 사람 수입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<DictionaryTag> list() {
        return jdbc.query(
                """
                SELECT t.tag_id, t.tag_name, t.tag_group, t.visit_role, t.pick_one_key, t.hidden_at,
                       (SELECT count(*) FROM user_profile_tags u WHERE u.tag_id = t.tag_id)
                       + (SELECT count(*) FROM user_excluded_tags e WHERE e.tag_id = t.tag_id) AS profiles
                FROM taste_tags t ORDER BY t.sort_order
                """,
                (rs, row) -> {
                    String visitRole = rs.getString("visit_role");
                    return new DictionaryTag(
                            rs.getInt("tag_id"),
                            rs.getString("tag_name"),
                            TasteTagGroup.valueOf(rs.getString("tag_group")),
                            visitRole == null ? null : VisitRole.valueOf(visitRole),
                            rs.getString("pick_one_key"),
                            rs.getObject("hidden_at") != null,
                            rs.getInt("profiles"),
                            0);
                });
    }

    /** 관리자가 직접 더합니다. 분류 맨 뒤에 붙습니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void add(String name, TasteTagGroup group, UUID adminId) {
        String cleaned = cleanName(name);
        if (TasteTagNames.exists(jdbc, cleaned)) throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 있는 태그예요.");
        int tagId = insert(cleaned, group);
        AdminActionLogs.write(jdbc, adminId, "TAG_ADD", "TAG", String.valueOf(tagId), group.name(), cleaned);
    }

    /** 태그 요청 승인(TagRequestModeration)에서 씁니다. 이미 있는 이름(대소문자 무시)이면 그대로 둡니다. */
    void addIfMissing(String name, TasteTagGroup group) {
        String cleaned = cleanName(name);
        if (!TasteTagNames.exists(jdbc, cleaned)) insert(cleaned, group);
    }

    /** 이름을 바꿉니다. 같은 이름이면 아무것도 하지 않고 null을 돌려줍니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public ChangedTag rename(int tagId, String name, UUID adminId) {
        StoredTag tag = lockEditable(tagId);
        String cleaned = cleanName(name);
        if (cleaned.equals(tag.name())) return null;
        if (!cleaned.equalsIgnoreCase(tag.name()) && TasteTagNames.exists(jdbc, cleaned)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 있는 태그 이름이에요.");
        }
        jdbc.update("UPDATE taste_tags SET tag_name = ? WHERE tag_id = ?", cleaned, tagId);
        AdminActionLogs.write(
                jdbc, adminId, "TAG_RENAME", "TAG", String.valueOf(tagId), null, tag.name() + " → " + cleaned);
        return new ChangedTag(tag.name(), cleaned, tag.group());
    }

    /** 다른 분류로 옮깁니다. 옮긴 분류의 맨 뒤에 붙습니다. 같은 분류면 null입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public ChangedTag move(int tagId, TasteTagGroup group, UUID adminId) {
        StoredTag tag = lockEditable(tagId);
        if (tag.group() == group) return null;
        if (tag.group() == TasteTagGroup.VISIT || group == TasteTagGroup.VISIT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "매장 이용 태그는 기록에 따로 저장돼 다른 분류와 오갈 수 없어요. 새로 더해 주세요.");
        }
        jdbc.update(
                "UPDATE taste_tags SET tag_group = ?, sort_order = ? WHERE tag_id = ?",
                group.name(),
                nextSortOrder(group),
                tagId);
        renumber(tag.group());
        AdminActionLogs.write(
                jdbc,
                adminId,
                "TAG_MOVE",
                "TAG",
                String.valueOf(tagId),
                group.name(),
                tag.group().name() + " → " + group.name());
        return new ChangedTag(tag.name(), tag.name(), group);
    }

    /** 분류 안 순서를 tagIds 순서로 다시 매깁니다. 그 분류의 태그를 빠짐없이 한 번씩 보내야 합니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void reorder(TasteTagGroup group, List<Integer> tagIds, UUID adminId) {
        List<Integer> current = jdbc.query(
                "SELECT tag_id FROM taste_tags WHERE tag_group = ? ORDER BY sort_order FOR UPDATE",
                (rs, row) -> rs.getInt("tag_id"),
                group.name());
        if (tagIds.size() != current.size() || !new HashSet<>(tagIds).equals(new HashSet<>(current))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "태그 목록이 바뀌었어요. 화면을 새로 고친 뒤 다시 옮겨 주세요.");
        }
        // 보낸 순서(배열 위치)대로 한 번의 UPDATE로 매깁니다. 태그 순번에는 유일 제약이 없어 한꺼번에 바꿔도 겹침 오류가 없습니다.
        jdbc.update(
                """
                UPDATE taste_tags t SET sort_order = ? + ordered.position
                FROM unnest(?::int[]) WITH ORDINALITY AS ordered(tag_id, position)
                WHERE t.tag_id = ordered.tag_id
                """,
                sortBase(group),
                (Object) tagIds.toArray(Integer[]::new));
        AdminActionLogs.write(jdbc, adminId, "TAG_REORDER", "TAG", group.name(), group.name(), null);
    }

    /** 숨기거나(hidden=true) 다시 보이게 합니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void setHidden(int tagId, boolean hidden, UUID adminId) {
        lockEditable(tagId);
        jdbc.update(
                "UPDATE taste_tags SET hidden_at = CASE WHEN ?::boolean THEN COALESCE(hidden_at, now()) END WHERE tag_id = ?",
                hidden,
                tagId);
        AdminActionLogs.write(
                jdbc, adminId, hidden ? "TAG_HIDE" : "TAG_SHOW", "TAG", String.valueOf(tagId), null, null);
    }

    /**
     * 매장 이용 태그의 쓰는 곳을 바꿉니다. 피하고 싶은 조건으로 고른 사람이 있으면 "찾을 때"(SEEK)로 바꾸지 않습니다(프로필 편집
     * 목록에서 사라져 그 사람이 뺄 수 없게 되므로).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void setVisitRole(int tagId, VisitRole role, UUID adminId) {
        StoredTag tag = lockVisit(tagId);
        if (role == tag.visitRole()) return;
        if (role == VisitRole.SEEK) {
            Integer avoiders = jdbc.queryForObject(
                    "SELECT count(*) FROM user_excluded_tags WHERE tag_id = ?", Integer.class, tagId);
            if (avoiders != null && avoiders > 0) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT, "피하고 싶은 조건으로 고른 사람이 " + avoiders + "명 있어 '찾을 때'로만 바꿀 수 없어요.");
            }
        }
        jdbc.update("UPDATE taste_tags SET visit_role = ? WHERE tag_id = ?", role.name(), tagId);
        AdminActionLogs.write(
                jdbc, adminId, "TAG_ROLE", "TAG", String.valueOf(tagId), role.name(), tag.visitRole() + " → " + role);
    }

    /**
     * 매장 이용 태그의 하나만 고르기 짝을 정합니다. partnerId가 있으면 그 태그의 묶음에 들어가고(짝에게 묶음이 없으면 새로 만듦),
     * null이면 묶음에서 뺍니다. 한 태그만 남은 묶음은 없앱니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void setPickOnePartner(int tagId, Integer partnerId, UUID adminId) {
        StoredTag tag = lockVisit(tagId);
        String key = null;
        if (partnerId != null) {
            if (partnerId == tagId) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "다른 태그를 골라 주세요.");
            StoredTag partner = lockVisit(partnerId);
            key = partner.pickOneKey() != null
                    ? partner.pickOneKey()
                    : "G" + UUID.randomUUID().toString().substring(0, 8);
            jdbc.update("UPDATE taste_tags SET pick_one_key = ? WHERE tag_id = ?", key, partnerId);
        }
        jdbc.update("UPDATE taste_tags SET pick_one_key = ? WHERE tag_id = ?", key, tagId);
        if (tag.pickOneKey() != null && !tag.pickOneKey().equals(key)) {
            jdbc.update(
                    """
                    UPDATE taste_tags SET pick_one_key = NULL
                    WHERE pick_one_key = ? AND (SELECT count(*) FROM taste_tags WHERE pick_one_key = ?) = 1
                    """,
                    tag.pickOneKey(),
                    tag.pickOneKey());
        }
        AdminActionLogs.write(
                jdbc,
                adminId,
                "TAG_PICK_ONE",
                "TAG",
                String.valueOf(tagId),
                key,
                partnerId == null ? null : String.valueOf(partnerId));
    }

    /** 아무도 쓰지 않은 태그만 지웁니다. records는 장소 DB의 기록 수입니다(matdagong-api가 먼저 셈). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void delete(int tagId, int records, UUID adminId) {
        StoredTag tag = lockEditable(tagId);
        Integer profiles = jdbc.queryForObject(
                """
                SELECT (SELECT count(*) FROM user_profile_tags WHERE tag_id = ?)
                       + (SELECT count(*) FROM user_excluded_tags WHERE tag_id = ?)
                """,
                Integer.class,
                tagId,
                tagId);
        if (records > 0 || (profiles != null && profiles > 0)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 쓰는 태그는 지울 수 없어요. 숨겨 주세요.");
        }
        jdbc.update("DELETE FROM taste_tags WHERE tag_id = ?", tagId);
        renumber(tag.group());
        AdminActionLogs.write(
                jdbc,
                adminId,
                "TAG_DELETE",
                "TAG",
                String.valueOf(tagId),
                tag.group().name(),
                tag.name());
    }

    /** 태그 번호로 이름을 찾습니다(지우기 전에 장소 DB에서 그 이름의 기록 수를 셀 때 씀). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public String nameOf(int tagId) {
        return jdbc
                .query("SELECT tag_name FROM taste_tags WHERE tag_id = ?", (rs, row) -> rs.getString("tag_name"), tagId)
                .stream()
                .findFirst()
                .orElseThrow(TasteTagDictionary::notFound);
    }

    /** 매장 이용 태그는 쓰는 곳을 "둘 다"(BOTH)로 넣습니다. 관리자가 "태그 관리"에서 고칩니다. */
    private int insert(String name, TasteTagGroup group) {
        return jdbc.queryForObject(
                "INSERT INTO taste_tags (tag_name, tag_group, sort_order, visit_role) VALUES (?, ?, ?, ?) RETURNING tag_id",
                Integer.class,
                name,
                group.name(),
                nextSortOrder(group),
                group == TasteTagGroup.VISIT ? VisitRole.BOTH.name() : null);
    }

    /** 분류 맨 뒤 순서입니다. 분류가 가득 찼으면 409입니다. */
    private int nextSortOrder(TasteTagGroup group) {
        Integer count =
                jdbc.queryForObject("SELECT count(*) FROM taste_tags WHERE tag_group = ?", Integer.class, group.name());
        if (count != null && count >= MAX_TAGS_PER_GROUP) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, group.label() + " 분류는 태그가 가득 찼어요(" + MAX_TAGS_PER_GROUP + "개).");
        }
        Integer last = jdbc.queryForObject(
                "SELECT max(sort_order) FROM taste_tags WHERE tag_group = ?", Integer.class, group.name());
        return last == null ? sortBase(group) + 1 : last + 1;
    }

    /** 옮기거나 지운 뒤 빈 순번을 당겨, 분류 안 순번이 99를 넘지 않게 합니다. */
    private void renumber(TasteTagGroup group) {
        int base = sortBase(group);
        jdbc.update(
                """
                UPDATE taste_tags t SET sort_order = ? + ordered.position
                FROM (SELECT tag_id, row_number() OVER (ORDER BY sort_order) AS position
                      FROM taste_tags WHERE tag_group = ?) ordered
                WHERE t.tag_id = ordered.tag_id AND t.sort_order <> ? + ordered.position
                """,
                base,
                group.name(),
                base);
    }

    /** 분류 시작값입니다. 분류 순서(taste_tag_groups.sort_order, 코드 선언 순서가 아님) × 100입니다. */
    private int sortBase(TasteTagGroup group) {
        Integer order = jdbc.queryForObject(
                "SELECT sort_order FROM taste_tag_groups WHERE tag_group = ?", Integer.class, group.name());
        return order * 100;
    }

    private StoredTag lockEditable(int tagId) {
        return jdbc
                .query(
                        "SELECT tag_name, tag_group, visit_role, pick_one_key FROM taste_tags WHERE tag_id = ? FOR UPDATE",
                        (rs, row) -> {
                            String visitRole = rs.getString("visit_role");
                            return new StoredTag(
                                    rs.getString("tag_name"),
                                    TasteTagGroup.valueOf(rs.getString("tag_group")),
                                    visitRole == null ? null : VisitRole.valueOf(visitRole),
                                    rs.getString("pick_one_key"));
                        },
                        tagId)
                .stream()
                .findFirst()
                .orElseThrow(TasteTagDictionary::notFound);
    }

    private StoredTag lockVisit(int tagId) {
        StoredTag tag = lockEditable(tagId);
        if (tag.group() != TasteTagGroup.VISIT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "매장 이용 태그에서만 정할 수 있어요.");
        }
        return tag;
    }

    /** 앞뒤·연속 공백을 정리하고(앱 태그 제안과 같은 TasteTagNames.clean) 비었거나 길면 400입니다. */
    private static String cleanName(String name) {
        String cleaned = name == null ? "" : TasteTagNames.clean(name);
        if (cleaned.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "태그 이름을 적어 주세요.");
        if (cleaned.length() > MAX_NAME_LENGTH) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "태그 이름은 " + MAX_NAME_LENGTH + "자까지 쓸 수 있어요.");
        }
        return cleaned;
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "태그를 찾지 못했어요.");
    }

    private record StoredTag(String name, TasteTagGroup group, VisitRole visitRole, String pickOneKey) {}
}
