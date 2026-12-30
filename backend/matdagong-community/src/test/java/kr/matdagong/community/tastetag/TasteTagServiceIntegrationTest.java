package kr.matdagong.community.tastetag;

import static kr.matdagong.community.tastetag.TasteTagModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * 앱이 한 번 받아 두는 태그 사전(분류별 고를 수 있는 수 + 태그 전체)을 실제 스키마로 확인합니다. 태그 사전은 마이그레이션이 넣은
 * 값이라 시험에서 숨긴 태그와 바꾼 한도는 되돌립니다.
 */
class TasteTagServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");

    private TagGroupLimits limits;
    private TasteTagService service;

    @BeforeEach
    void setUp() {
        limits = new TagGroupLimits(jdbc);
        service = new TasteTagService(jdbc, limits);
    }

    @AfterEach
    void restore() {
        jdbc.update("UPDATE taste_tags SET hidden_at = NULL WHERE tag_name = '한식'");
        truncate("admin_action_logs");
    }

    @Test
    void 태그_사전은_분류_순서대로_고를_수_있는_수와_모든_태그를_함께_준다() {
        TasteTagCatalog catalog = service.catalog();

        // 분류는 DB의 표시 순서이고, 수는 taste_tag_groups 값 그대로입니다.
        List<String> groupOrder =
                jdbc.queryForList("SELECT tag_group FROM taste_tag_groups ORDER BY sort_order", String.class);
        assertThat(catalog.groups())
                .extracting(limit -> limit.tagGroup().name())
                .containsExactlyElementsOf(groupOrder);
        assertThat(catalog.groups()).allSatisfy(limit -> assertThat(jdbc.queryForMap(
                        "SELECT profile_max, record_max FROM taste_tag_groups WHERE tag_group = ?",
                        limit.tagGroup().name()))
                .containsEntry("profile_max", limit.profileMax())
                .containsEntry("record_max", limit.recordMax()));

        // 태그는 빠짐없이, 분류 순서·분류 안 순서(sort_order)대로입니다.
        assertThat(catalog.tags())
                .extracting(TasteTagView::name)
                .containsExactlyElementsOf(
                        jdbc.queryForList("SELECT tag_name FROM taste_tags ORDER BY sort_order", String.class));
        assertThat(catalog.tags()).isEqualTo(service.list());
        List<String> tagGroupOrder = catalog.tags().stream()
                .map(tag -> tag.tagGroup().name())
                .distinct()
                .toList();
        assertThat(tagGroupOrder)
                .containsExactlyElementsOf(
                        groupOrder.stream().filter(tagGroupOrder::contains).toList());
        // 매장 이용 태그만 쓰는 곳(visitRole)이 있습니다.
        assertThat(catalog.tags()).allSatisfy(tag -> assertThat(tag.visitRole() != null)
                .isEqualTo(tag.tagGroup() == TasteTagGroup.VISIT));
    }

    @Test
    void 숨긴_태그도_사전에_담아_숨김으로_알리고_바꾼_한도가_바로_나온다() {
        assertThat(tag("한식").hidden()).isFalse();
        TagGroupLimit before = limit(TasteTagGroup.CUISINE);

        jdbc.update("UPDATE taste_tags SET hidden_at = now() WHERE tag_name = '한식'");
        limits.update(TasteTagGroup.CUISINE, before.profileMax() + 1, before.recordMax() + 2, ADMIN);

        try {
            // 화면은 숨긴 태그를 새로 고르는 목록에서만 빼므로 사전에서는 빠지지 않습니다.
            assertThat(tag("한식").hidden()).isTrue();
            assertThat(limit(TasteTagGroup.CUISINE))
                    .isEqualTo(
                            new TagGroupLimit(TasteTagGroup.CUISINE, before.profileMax() + 1, before.recordMax() + 2));
        } finally {
            limits.update(TasteTagGroup.CUISINE, before.profileMax(), before.recordMax(), ADMIN);
        }
    }

    private TasteTagView tag(String name) {
        return service.catalog().tags().stream()
                .filter(tag -> tag.name().equals(name))
                .findFirst()
                .orElseThrow();
    }

    private TagGroupLimit limit(TasteTagGroup group) {
        return service.catalog().groups().stream()
                .filter(limit -> limit.tagGroup() == group)
                .findFirst()
                .orElseThrow();
    }
}
