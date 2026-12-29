package kr.matdagong.community.tastetag;

import static kr.matdagong.community.tastetag.TasteTagModels.TagGroupLimit;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.cache.CachedValue;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.CommunityDatabase;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 분류마다 고를 수 있는 수(taste_tag_groups)입니다. 프로필 저장(UserProfileService)·기록 저장(장소 모듈, TasteTagDirectory)·앱(태그
 * 사전 응답의 groups)이 모두 이 값을 씁니다. 관리자 "태그 관리"에서 고칩니다. 낮추면 이미 더 많이 고른 사람은 다음에 고쳐 저장할 때
 * 줄여야 합니다(지금 고른 것은 지우지 않음).
 */
@Service
public class TagGroupLimits {
    /** 관리자 화면 입력 칸과 DB CHECK(ck_taste_tag_groups_*_max)의 범위입니다. */
    static final int MIN = 1;

    static final int MAX = 30;

    private final JdbcTemplate jdbc;
    private final CachedValue<Map<TasteTagGroup, TagGroupLimit>> limits;

    public TagGroupLimits(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.limits = new CachedValue<>(this::load, Duration.ofMinutes(1));
    }

    /** 분류 표시 순서(taste_tag_groups.sort_order, 태그 순서의 분류 시작값과 같은 기준)대로 모두 줍니다. */
    public List<TagGroupLimit> all() {
        return List.copyOf(limits.get().values());
    }

    /** 프로필에서 이 분류로 고를 수 있는 수(매장 이용은 피하고 싶은 조건 수)입니다. */
    public int profileMax(TasteTagGroup group) {
        return limits.get().get(group).profileMax();
    }

    /** 기록 한 건에 이 분류로 붙일 수 있는 수입니다. */
    public int recordMax(TasteTagGroup group) {
        return limits.get().get(group).recordMax();
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void update(TasteTagGroup group, int profileMax, int recordMax, UUID adminId) {
        if (profileMax < MIN || profileMax > MAX || recordMax < MIN || recordMax > MAX) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "고를 수 있는 수는 " + MIN + "부터 " + MAX + "까지 정할 수 있어요.");
        }
        TagGroupLimit before = load().get(group);
        jdbc.update(
                """
                UPDATE taste_tag_groups SET profile_max = ?, record_max = ?, updated_dt = now(), updated_by = ?
                WHERE tag_group = ?
                """,
                profileMax,
                recordMax,
                adminId,
                group.name());
        AdminActionLogs.write(
                jdbc,
                adminId,
                "TAG_GROUP_LIMIT",
                "TAG_GROUP",
                group.name(),
                null,
                before.profileMax() + "/" + before.recordMax() + " → " + profileMax + "/" + recordMax);
        limits.invalidate();
    }

    private Map<TasteTagGroup, TagGroupLimit> load() {
        // 넣은 순서를 지키는 Map이라 all()이 DB의 분류 순서(sort_order)대로 나갑니다(EnumMap이면 enum 순서로 바뀜).
        Map<TasteTagGroup, TagGroupLimit> loaded = new LinkedHashMap<>();
        jdbc.query("SELECT tag_group, profile_max, record_max FROM taste_tag_groups ORDER BY sort_order", rs -> {
            TasteTagGroup group = TasteTagGroup.valueOf(rs.getString("tag_group"));
            loaded.put(group, new TagGroupLimit(group, rs.getInt("profile_max"), rs.getInt("record_max")));
        });
        return loaded;
    }
}
