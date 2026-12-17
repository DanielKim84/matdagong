package kr.matdagong.community;

import java.util.List;
import kr.matdagong.common.module.TasteTagDirectory;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.tastetag.TagGroupLimits;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** 장소 모듈이 묻는 태그 사전 값(TasteTagDirectory)을 커뮤니티 DB taste_tags·taste_tag_groups에서 읽어 답합니다. */
@Component
class TasteTagDirectoryAdapter implements TasteTagDirectory {
    private final JdbcTemplate jdbc;
    private final TagGroupLimits limits;

    TasteTagDirectoryAdapter(@CommunityDatabase JdbcTemplate jdbc, TagGroupLimits limits) {
        this.jdbc = jdbc;
        this.limits = limits;
    }

    /**
     * 기록 저장 때만 불리고 70줄 남짓이라 그때그때 읽습니다. 메모리에 두면 관리자가 이름을 바꾼 직후 옛 이름으로 저장된 기록이 기록 태그
     * 맞추기(PlaceAdminLookups.changeRecordTags)를 비켜 갈 수 있습니다.
     */
    @Override
    public List<DirectoryTag> tags() {
        return jdbc.query(
                "SELECT tag_name, tag_group, pick_one_key FROM taste_tags ORDER BY sort_order",
                (rs, row) -> new DirectoryTag(
                        rs.getString("tag_name"),
                        TasteTagGroup.valueOf(rs.getString("tag_group")),
                        rs.getString("pick_one_key")));
    }

    @Override
    public int recordMax(TasteTagGroup group) {
        return limits.recordMax(group);
    }
}
