package kr.matdagong.community.admin;

import static kr.matdagong.community.admin.TagModerationModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.setting.OperationSettingsStore;
import kr.matdagong.community.tastetag.TagGroupLimits;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequest;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestStatus;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestType;
import kr.matdagong.community.tastetag.TasteTagModels.VisitRole;
import kr.matdagong.community.tastetag.TasteTagRequestService;
import kr.matdagong.community.tastetag.TasteTagService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 관리자 "태그 요청"(같은 이름 묶음, 분류 바꿔 승인, 매장 이용 제안도 사전에 넣음, 거절 사유)과 "태그 관리"(더하기·이름·분류·
 * 순서·숨기기·지우기, 매장 이용 태그의 쓰는 곳·하나만 고르기 짝)를 실제 스키마로 확인합니다. 태그 사전은 마이그레이션이 넣은 값이라 시험에서 만든 태그만 지우고 순서는 되돌립니다.
 */
class TagModerationIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");
    private static final UUID FIRST = UUID.fromString("50000000-0000-0000-0000-000000000001");
    private static final UUID SECOND = UUID.fromString("50000000-0000-0000-0000-000000000002");
    private static final UUID THIRD = UUID.fromString("50000000-0000-0000-0000-000000000003");

    private NotificationService notifications;
    private TasteTagRequestService userRequests;
    private TasteTagDictionary dictionary;
    private TagRequestModeration moderation;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_notifications, admin_action_logs");
        cleanTestTags();
        notifications = new NotificationService(jdbc, new OperationSettingsStore(jdbc));
        userRequests = new TasteTagRequestService(jdbc);
        dictionary = new TasteTagDictionary(jdbc);
        moderation = new TagRequestModeration(jdbc, dictionary, notifications);
        for (UUID accountId : List.of(FIRST, SECOND, THIRD)) {
            jdbc.update(
                    "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                    accountId,
                    "맛객" + accountId.toString().substring(35));
        }
    }

    @AfterEach
    void cleanTestTags() {
        jdbc.update(
                "DELETE FROM user_profile_tags WHERE tag_id IN (SELECT tag_id FROM taste_tags WHERE tag_name LIKE '시험%')");
        jdbc.update(
                "DELETE FROM user_excluded_tags WHERE tag_id IN (SELECT tag_id FROM taste_tags WHERE tag_name LIKE '시험%')");
        jdbc.update("DELETE FROM taste_tags WHERE tag_name LIKE '시험%'");
    }

    @Test
    void 같은_이름_요청은_한_줄로_묶고_바꾼_분류로_승인하면_사전에_들어가고_모두에게_알린다() {
        request(FIRST, TagRequestType.TAG, "시험 혼밥", TasteTagGroup.OCCASION, "혼자 가기 좋은 곳");
        request(SECOND, TagRequestType.TAG, "시험 혼밥", TasteTagGroup.MOOD, null);
        request(THIRD, TagRequestType.TAG, "시험 혼밥", TasteTagGroup.OCCASION, "눈치 안 보여요");

        TagRequestRow row = moderation.open(ListCursor.OLDEST, 20).getFirst();
        assertThat(row.requesters()).isEqualTo(3);
        assertThat(row.tagGroup()).isEqualTo(TasteTagGroup.OCCASION);
        assertThat(row.otherGroups()).containsEntry(TasteTagGroup.MOOD, 1);
        assertThat(row.reasons()).containsExactly("혼자 가기 좋은 곳", "눈치 안 보여요");
        assertThat(moderation.countOpen()).isEqualTo(1);

        moderation.decide(row.groupId(), true, TasteTagGroup.TASTE, null, ADMIN);

        assertThat(new TasteTagService(jdbc, new TagGroupLimits(jdbc)).list())
                .filteredOn(tag -> tag.name().equals("시험 혼밥"))
                .singleElement()
                .satisfies(tag -> assertThat(tag.tagGroup()).isEqualTo(TasteTagGroup.TASTE));
        assertThat(moderation.countOpen()).isZero();
        assertThat(moderation.handled(TagRequestStatus.APPROVED, ListCursor.NEWEST, "혼밥", 20))
                .singleElement()
                .satisfies(done -> {
                    assertThat(done.tagGroup()).isEqualTo(TasteTagGroup.TASTE);
                    assertThat(done.requesters()).isEqualTo(3);
                    assertThat(done.reviewerId()).isEqualTo(ADMIN);
                });
        assertThat(userRequests.mine(SECOND, TagRequestType.TAG).getFirst().tagGroup())
                .isEqualTo(TasteTagGroup.TASTE);
        for (UUID accountId : List.of(FIRST, SECOND, THIRD)) {
            assertThat(notifications.list(accountId, null, KoreaTime.ZONE).items())
                    .extracting(item -> item.title())
                    .containsExactly("제안한 태그가 추가됐어요.");
        }
        assertStatus(
                () -> moderation.decide(row.groupId(), true, TasteTagGroup.TASTE, null, ADMIN), HttpStatus.CONFLICT);
    }

    @Test
    void 매장_이용_제안은_승인하면_매장_이용_태그로_넣고_거절은_사유를_남긴다() {
        request(FIRST, TagRequestType.PLACE_INFO, "시험 콘센트", TasteTagGroup.VISIT, null);
        request(SECOND, TagRequestType.TAG, "시험 별로", TasteTagGroup.TASTE, null);
        List<TagRequestRow> rows = moderation.open(ListCursor.OLDEST, 20);

        moderation.decide(rows.get(0).groupId(), true, TasteTagGroup.TASTE, null, ADMIN);
        moderation.decide(rows.get(1).groupId(), false, null, "이미 비슷한 태그가 있어요.", ADMIN);

        assertThat(new TasteTagService(jdbc, new TagGroupLimits(jdbc)).list())
                .filteredOn(tag -> tag.name().startsWith("시험"))
                .singleElement()
                .satisfies(tag -> {
                    assertThat(tag.name()).isEqualTo("시험 콘센트");
                    assertThat(tag.tagGroup()).isEqualTo(TasteTagGroup.VISIT);
                    assertThat(tag.visitRole()).isEqualTo(VisitRole.BOTH);
                });
        assertThat(notifications
                        .list(FIRST, null, KoreaTime.ZONE)
                        .items()
                        .getFirst()
                        .title())
                .isEqualTo("제안한 태그가 추가됐어요.");
        assertThat(notifications
                        .list(SECOND, null, KoreaTime.ZONE)
                        .items()
                        .getFirst()
                        .message())
                .isEqualTo("이미 비슷한 태그가 있어요.");
        assertThat(userRequests.mine(SECOND, TagRequestType.TAG).getFirst().reviewNote())
                .isEqualTo("이미 비슷한 태그가 있어요.");
        assertThat(moderation.countHandled(TagRequestStatus.REJECTED, null)).isEqualTo(1);
        assertThat(moderation.countHandled(TagRequestStatus.APPROVED, null)).isEqualTo(1);
    }

    @Test
    void 태그_관리는_더하고_이름과_분류를_바꾸고_쓴_태그는_숨기기만_한다() {
        dictionary.add("  시험   감칠맛 ", TasteTagGroup.TASTE, ADMIN);
        DictionaryTag added = tag("시험 감칠맛");
        assertStatus(() -> dictionary.add("시험 감칠맛", TasteTagGroup.MOOD, ADMIN), HttpStatus.CONFLICT);

        ChangedTag renamed = dictionary.rename(added.tagId(), "시험 감칠맛 폭발", ADMIN);
        assertThat(renamed).isEqualTo(new ChangedTag("시험 감칠맛", "시험 감칠맛 폭발", TasteTagGroup.TASTE));
        ChangedTag moved = dictionary.move(added.tagId(), TasteTagGroup.MOOD, ADMIN);
        assertThat(moved.tagGroup()).isEqualTo(TasteTagGroup.MOOD);
        assertThat(tag("시험 감칠맛 폭발").tagGroup()).isEqualTo(TasteTagGroup.MOOD);

        jdbc.update("INSERT INTO user_profile_tags (account_id, tag_id) VALUES (?, ?)", FIRST, added.tagId());
        assertThat(tag("시험 감칠맛 폭발").profiles()).isEqualTo(1);
        assertStatus(() -> dictionary.delete(added.tagId(), 0, ADMIN), HttpStatus.CONFLICT);
        dictionary.setHidden(added.tagId(), true, ADMIN);
        assertThat(new TasteTagService(jdbc, new TagGroupLimits(jdbc)).list())
                .filteredOn(tag -> tag.name().equals("시험 감칠맛 폭발"))
                .singleElement()
                .satisfies(tag -> assertThat(tag.hidden()).isTrue());

        jdbc.update("DELETE FROM user_profile_tags WHERE tag_id = ?", added.tagId());
        assertStatus(() -> dictionary.delete(added.tagId(), 3, ADMIN), HttpStatus.CONFLICT);
        dictionary.delete(added.tagId(), 0, ADMIN);
        assertThat(dictionary.list()).noneMatch(tag -> tag.name().startsWith("시험"));
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM admin_action_logs WHERE target_type = 'TAG'", Integer.class))
                .isEqualTo(5);
    }

    @Test
    void 매장_이용_태그도_더하고_쓰는_곳과_하나만_고르기_짝을_정한다() {
        dictionary.add("시험 콘센트", TasteTagGroup.VISIT, ADMIN);
        dictionary.add("시험 와이파이", TasteTagGroup.VISIT, ADMIN);
        dictionary.add("시험 와이파이 없음", TasteTagGroup.VISIT, ADMIN);
        DictionaryTag outlet = tag("시험 콘센트");
        DictionaryTag wifi = tag("시험 와이파이");
        DictionaryTag noWifi = tag("시험 와이파이 없음");
        assertThat(outlet.visitRole()).isEqualTo(VisitRole.BOTH);

        dictionary.setPickOnePartner(wifi.tagId(), noWifi.tagId(), ADMIN);
        assertThat(tag("시험 와이파이").pickOneKey())
                .isNotNull()
                .isEqualTo(tag("시험 와이파이 없음").pickOneKey());
        dictionary.setPickOnePartner(outlet.tagId(), wifi.tagId(), ADMIN);
        assertThat(tag("시험 콘센트").pickOneKey()).isEqualTo(tag("시험 와이파이").pickOneKey());
        dictionary.setPickOnePartner(outlet.tagId(), null, ADMIN);
        dictionary.setPickOnePartner(wifi.tagId(), null, ADMIN);
        assertThat(tag("시험 콘센트").pickOneKey()).isNull();
        assertThat(tag("시험 와이파이 없음").pickOneKey()).as("혼자 남은 묶음은 없앰").isNull();

        jdbc.update("INSERT INTO user_excluded_tags (account_id, tag_id) VALUES (?, ?)", FIRST, outlet.tagId());
        assertStatus(() -> dictionary.setVisitRole(outlet.tagId(), VisitRole.SEEK, ADMIN), HttpStatus.CONFLICT);
        dictionary.setVisitRole(outlet.tagId(), VisitRole.AVOID, ADMIN);
        assertThat(tag("시험 콘센트").visitRole()).isEqualTo(VisitRole.AVOID);

        ChangedTag renamed = dictionary.rename(outlet.tagId(), "시험 콘센트 많음", ADMIN);
        assertThat(renamed.tagGroup()).isEqualTo(TasteTagGroup.VISIT);
        assertStatus(() -> dictionary.move(outlet.tagId(), TasteTagGroup.MOOD, ADMIN), HttpStatus.BAD_REQUEST);
        DictionaryTag taste = dictionary.list().stream()
                .filter(tag -> tag.tagGroup() == TasteTagGroup.TASTE)
                .findFirst()
                .orElseThrow();
        assertStatus(() -> dictionary.move(taste.tagId(), TasteTagGroup.VISIT, ADMIN), HttpStatus.BAD_REQUEST);
        assertStatus(() -> dictionary.setVisitRole(taste.tagId(), VisitRole.SEEK, ADMIN), HttpStatus.BAD_REQUEST);
    }

    @Test
    void 순서는_분류의_태그를_빠짐없이_보내야_바뀐다() {
        List<Integer> original = dictionary.list().stream()
                .filter(tag -> tag.tagGroup() == TasteTagGroup.CAFE)
                .map(DictionaryTag::tagId)
                .toList();
        List<Integer> reversed = new ArrayList<>(original);
        Collections.reverse(reversed);
        assertStatus(
                () -> dictionary.reorder(TasteTagGroup.CAFE, reversed.subList(1, reversed.size()), ADMIN),
                HttpStatus.CONFLICT);
        try {
            dictionary.reorder(TasteTagGroup.CAFE, reversed, ADMIN);
            assertThat(dictionary.list().stream()
                            .filter(tag -> tag.tagGroup() == TasteTagGroup.CAFE)
                            .map(DictionaryTag::tagId))
                    .containsExactlyElementsOf(reversed);
        } finally {
            dictionary.reorder(TasteTagGroup.CAFE, original, ADMIN);
        }
    }

    private void request(UUID accountId, TagRequestType type, String name, TasteTagGroup group, String reason) {
        userRequests.create(accountId, new TagRequest(type, name, group, reason));
    }

    private DictionaryTag tag(String name) {
        return dictionary.list().stream()
                .filter(tag -> tag.name().equals(name))
                .findFirst()
                .orElseThrow();
    }

    private static void assertStatus(Runnable action, HttpStatus status) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                        exception.getStatusCode())
                .isEqualTo(status));
    }
}
