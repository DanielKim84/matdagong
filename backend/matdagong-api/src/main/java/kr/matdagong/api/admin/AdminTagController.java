package kr.matdagong.api.admin;

import static kr.matdagong.community.admin.TagModerationModels.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.admin.TagRequestModeration;
import kr.matdagong.community.admin.TasteTagDictionary;
import kr.matdagong.community.profile.ProfileTagSync;
import kr.matdagong.community.tastetag.TagGroupLimits;
import kr.matdagong.community.tastetag.TasteTagModels.TagGroupLimit;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestStatus;
import kr.matdagong.community.tastetag.TasteTagModels.VisitRole;
import kr.matdagong.place.admin.PlaceAdminLookups;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다공 관리자 "태그 요청"·"태그 관리" 화면입니다. 태그 사전·요청은 커뮤니티 DB에, 기록 태그는 장소 DB에 있어 두 모듈 밖인
 * 이곳에서 합칩니다. 태그 이름·분류를 바꾸면 커뮤니티 DB를 먼저 바꾼 뒤 장소 DB의 기록 태그를 같은 값으로 맞춥니다(두 DB라 한
 * 트랜잭션으로 묶을 수 없음). 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 */
@RestController
public class AdminTagController {
    private final TagRequestModeration requests;
    private final TasteTagDictionary dictionary;
    private final PlaceAdminLookups places;
    private final TagGroupLimits limits;
    private final ProfileTagSync profileTags;

    public AdminTagController(
            TagRequestModeration requests,
            TasteTagDictionary dictionary,
            PlaceAdminLookups places,
            TagGroupLimits limits,
            ProfileTagSync profileTags) {
        this.requests = requests;
        this.dictionary = dictionary;
        this.places = places;
        this.limits = limits;
        this.profileTags = profileTags;
    }

    /**
     * status=PENDING은 기다리는 요청(먼저 온 순서), APPROVED·REJECTED는 처리한 요청(최근 순서, q로 태그 이름 찾기)입니다.
     * 같은 이름의 요청은 한 줄로 묶어 20줄씩 줍니다.
     */
    @GetMapping("/api/v1/admin/tag-requests")
    public AdminPage<TagRequestRow> tagRequests(
            @RequestParam(defaultValue = "PENDING") TagRequestStatus status,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String q) {
        Map<String, Integer> counts = Map.of(
                TagRequestStatus.PENDING.name(), requests.countOpen(),
                TagRequestStatus.APPROVED.name(), requests.countHandled(TagRequestStatus.APPROVED, q),
                TagRequestStatus.REJECTED.name(), requests.countHandled(TagRequestStatus.REJECTED, q));
        if (status == TagRequestStatus.PENDING) {
            return AdminPage.of(
                    requests.open(ListCursor.parseOr(cursor, ListCursor.OLDEST), AdminPage.PAGE_SIZE + 1),
                    row -> new ListCursor(row.requestedAt(), row.groupId()),
                    counts);
        }
        return AdminPage.of(
                requests.handled(status, ListCursor.parseOr(cursor, ListCursor.NEWEST), q, AdminPage.PAGE_SIZE + 1),
                row -> new ListCursor(row.reviewedAt(), row.groupId()),
                counts);
    }

    /** groupId 묶음을 승인(approve=true, tagGroup 분류로)하거나 거절합니다. note는 신청한 사람에게 보낼 안내입니다(선택). */
    @PostMapping("/api/v1/admin/tag-requests/{groupId}/decision")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void decideTagRequest(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID groupId,
            @Valid @RequestBody TagRequestDecision request) {
        requests.decide(groupId, request.approve(), request.tagGroup(), request.note(), AuthenticatedAccount.id(jwt));
    }

    /** 태그 사전 전체와 분류별 고를 수 있는 수입니다(한도는 AdminSettingController에서 고침). records는 장소 DB의 기록 수입니다. */
    @GetMapping("/api/v1/admin/taste-tags")
    public TagDictionaryView tasteTags() {
        Map<String, Integer> records = places.tagRecordCounts();
        List<DictionaryTag> tags = dictionary.list().stream()
                .map(tag -> tag.withRecords(records.getOrDefault(tag.name(), 0)))
                .toList();
        return new TagDictionaryView(limits.all(), tags);
    }

    @PostMapping("/api/v1/admin/taste-tags")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addTag(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody NewTag request) {
        dictionary.add(request.name(), request.tagGroup(), AuthenticatedAccount.id(jwt));
    }

    /**
     * 이름(name)·분류(tagGroup)·숨김(hidden)·매장 이용 태그의 쓰는 곳(visitRole) 중 보낸 것만 바꿉니다. 한 번에 하나만 보냅니다(화면이
     * 칸마다 따로 저장). 하나만 고르기 짝은 null도 뜻이 있어 따로 받습니다(PUT …/pick-one).
     */
    @PatchMapping("/api/v1/admin/taste-tags/{tagId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changeTag(
            @AuthenticationPrincipal Jwt jwt, @PathVariable int tagId, @Valid @RequestBody TagChange request) {
        UUID adminId = AuthenticatedAccount.id(jwt);
        ChangedTag changed = null;
        if (request.name() != null) changed = dictionary.rename(tagId, request.name(), adminId);
        else if (request.tagGroup() != null) changed = dictionary.move(tagId, request.tagGroup(), adminId);
        else if (request.hidden() != null) dictionary.setHidden(tagId, request.hidden(), adminId);
        else if (request.visitRole() != null) dictionary.setVisitRole(tagId, request.visitRole(), adminId);
        if (changed != null) places.changeRecordTags(changed.oldName(), changed.newName(), changed.tagGroup());
        // 분류를 옮기면 장소 DB의 프로필 취향 태그 복사본(분류별 취향 %)도 다시 적습니다.
        if (changed != null && request.tagGroup() != null) profileTags.syncAll();
    }

    /** 매장 이용 태그의 하나만 고르기 짝입니다. partnerTagId가 null이면 짝을 풉니다. */
    @PutMapping("/api/v1/admin/taste-tags/{tagId}/pick-one")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setPickOne(@AuthenticationPrincipal Jwt jwt, @PathVariable int tagId, @RequestBody PickOne request) {
        dictionary.setPickOnePartner(tagId, request.partnerTagId(), AuthenticatedAccount.id(jwt));
    }

    /** 분류 안 순서를 tagIds 순서로 바꿉니다(화면에서 끌어 옮긴 결과). */
    @PutMapping("/api/v1/admin/taste-tags/order")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reorderTags(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TagOrder request) {
        dictionary.reorder(request.tagGroup(), request.tagIds(), AuthenticatedAccount.id(jwt));
    }

    /** 아무도 쓰지 않은 태그만 지웁니다. 쓴 태그는 409로 숨기기를 안내합니다. */
    @DeleteMapping("/api/v1/admin/taste-tags/{tagId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTag(@AuthenticationPrincipal Jwt jwt, @PathVariable int tagId) {
        int records = places.tagRecordCount(dictionary.nameOf(tagId));
        dictionary.delete(tagId, records, AuthenticatedAccount.id(jwt));
    }

    public record TagRequestDecision(
            boolean approve, TasteTagGroup tagGroup, @Size(max = 300, message = "안내는 300자까지 적을 수 있어요.") String note) {}

    public record NewTag(String name, @NotNull(message = "분류를 골라 주세요.") TasteTagGroup tagGroup) {}

    public record TagChange(String name, TasteTagGroup tagGroup, Boolean hidden, VisitRole visitRole) {}

    public record PickOne(Integer partnerTagId) {}

    public record TagDictionaryView(List<TagGroupLimit> groups, List<DictionaryTag> tags) {}

    public record TagOrder(
            @NotNull(message = "분류를 골라 주세요.") TasteTagGroup tagGroup,
            @NotNull(message = "순서를 보내 주세요.") List<Integer> tagIds) {}
}
