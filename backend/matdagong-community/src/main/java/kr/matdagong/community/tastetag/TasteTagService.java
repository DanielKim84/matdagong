package kr.matdagong.community.tastetag;

import static kr.matdagong.community.tastetag.TasteTagModels.*;

import java.util.List;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.CommunityDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 가입과 프로필 설정, 기록하기 화면에서 고를 수 있는 공통 취향 태그 사전을 조회합니다. */
@Service
public class TasteTagService {
    private final JdbcTemplate jdbc;
    private final TagGroupLimits limits;

    public TasteTagService(@CommunityDatabase JdbcTemplate jdbc, TagGroupLimits limits) {
        this.jdbc = jdbc;
        this.limits = limits;
    }

    /** 앱이 한 번 받아 두고 쓰는 태그 사전 전체입니다(분류별 고를 수 있는 수와 태그). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public TasteTagCatalog catalog() {
        return new TasteTagCatalog(limits.all(), list());
    }

    /** sort_order가 분류 시작값 + 순번이라, 이 순서 그대로 분류 순서와 분류 안 순서가 됩니다. 숨긴 태그도 담습니다(TasteTagView.hidden). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<TasteTagView> list() {
        return jdbc.query(
                "SELECT tag_name, tag_group, visit_role, pick_one_key, hidden_at FROM taste_tags ORDER BY sort_order",
                (rs, row) -> {
                    String visitRole = rs.getString("visit_role");
                    return new TasteTagView(
                            rs.getString("tag_name"),
                            TasteTagGroup.valueOf(rs.getString("tag_group")),
                            visitRole == null ? null : VisitRole.valueOf(visitRole),
                            rs.getString("pick_one_key"),
                            rs.getObject("hidden_at") != null);
                });
    }
}
