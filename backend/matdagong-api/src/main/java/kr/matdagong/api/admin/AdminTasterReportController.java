package kr.matdagong.api.admin;

import static kr.matdagong.community.admin.ReportModerationModels.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.community.admin.TasterAppealModeration;
import kr.matdagong.community.admin.TasterReportModeration;
import kr.matdagong.place.admin.PlaceAdminLookups;
import kr.matdagong.place.admin.PlacePhotoModeration;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "맛객 신고"·"이의 신청" 화면입니다. 신고·신청은 커뮤니티 DB에 있고, 신고한 가게 이름·공개 기록 수·맛객 사진은 장소
 * DB에서 읽어 덧붙이므로 두 모듈 밖인 이곳에서 합칩니다. 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 */
@RestController
public class AdminTasterReportController {
    /** 맛객 신고 오른쪽 칸 "이 맛객의 사진"을 한 번에 불러오는 수입니다(그 뒤는 "더 보기"로 같은 수만큼씩). */
    static final int TASTER_PHOTO_PAGE_SIZE = 12;

    private final TasterReportModeration reports;
    private final TasterAppealModeration appeals;
    private final PlaceAdminLookups places;
    private final PlacePhotoModeration placePhotos;
    private final ProfilePhotoModeration profilePhotos;
    private final TasterDirectory tasters;

    public AdminTasterReportController(
            TasterReportModeration reports,
            TasterAppealModeration appeals,
            PlaceAdminLookups places,
            PlacePhotoModeration placePhotos,
            ProfilePhotoModeration profilePhotos,
            TasterDirectory tasters) {
        this.reports = reports;
        this.appeals = appeals;
        this.places = places;
        this.placePhotos = placePhotos;
        this.profilePhotos = profilePhotos;
        this.tasters = tasters;
    }

    /** status=OPEN은 확인할 맛객(먼저 오른 순서), DONE은 처리 끝(최근 순서, q로 닉네임 찾기)입니다. 20줄씩 줍니다. */
    @GetMapping("/api/v1/admin/taster-reports")
    public AdminPage<?> tasterReports(
            @RequestParam(defaultValue = "OPEN") ListStatus status,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String q) {
        Map<String, Integer> counts = Map.of("OPEN", reports.countOpen(), "DONE", reports.countDecisions(q));
        if (status == ListStatus.OPEN) {
            return AdminPage.of(
                    reports.openTasters(ListCursor.parseOr(cursor, ListCursor.OLDEST), AdminPage.PAGE_SIZE + 1),
                    row -> new ListCursor(row.requestedAt(), row.accountId()),
                    counts);
        }
        return AdminPage.of(
                reports.decisions(ListCursor.parseOr(cursor, ListCursor.NEWEST), q, AdminPage.PAGE_SIZE + 1),
                row -> new ListCursor(row.handledAt(), row.accountId()),
                counts);
    }

    /** 오른쪽 칸입니다. photos는 "이 맛객의 사진" 첫 묶음이고, 다음 묶음은 {@link #tasterPhotos}로 받습니다. */
    @GetMapping("/api/v1/admin/taster-reports/{accountId}")
    public TasterReportView tasterReport(@PathVariable UUID accountId) {
        ReportedTasterDetail detail = reports.detail(accountId);
        return new TasterReportView(
                detail.withReports(withPlaceNames(detail.reports())),
                places.publicRecordCount(accountId),
                photosOf(accountId, detail.nickname(), AdminPhotoController.LATEST_FIRST));
    }

    /** "이 맛객의 사진" 다음 묶음입니다. cursor는 앞 묶음의 nextCursor(PhotoCursor)입니다. */
    @GetMapping("/api/v1/admin/taster-reports/{accountId}/photos")
    public ListSlice<ModeratedPhoto> tasterPhotos(@PathVariable UUID accountId, @RequestParam String cursor) {
        String nickname = tasters.nicknames(List.of(accountId)).get(accountId);
        if (nickname == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "맛객 정보를 찾을 수 없어요.");
        return photosOf(accountId, nickname, PhotoCursor.parse(cursor));
    }

    /**
     * 장소 DB(기록·메뉴, 공개 기록만)와 커뮤니티 DB(프로필·배경)의 사진을 올린 시각 최신순(시각, 종류, ID)으로 합쳐 한 묶음을
     * 자릅니다. 두 DB 모두 before 뒤로 묶음 크기+1장씩 읽으므로, 합친 묶음의 마지막 사진 위치에서 다음 묶음을 이어 읽으면 빠지거나 두 번
     * 나오는 사진이 없습니다(관리자 사진 목록 AdminPhotoController.photos와 같은 방식).
     */
    private ListSlice<ModeratedPhoto> photosOf(UUID accountId, String nickname, PhotoCursor before) {
        List<ModeratedPhoto> merged =
                new ArrayList<>(placePhotos.photosOf(accountId, before, TASTER_PHOTO_PAGE_SIZE + 1));
        merged.addAll(profilePhotos.photosOf(accountId, before, TASTER_PHOTO_PAGE_SIZE + 1));
        merged.sort(AdminPhotoController.UPLOADED_ORDER.reversed());
        ListSlice<ModeratedPhoto> slice = ListSlice.of(merged, TASTER_PHOTO_PAGE_SIZE, photo -> photo.uploadedPosition()
                .encode());
        return new ListSlice<>(
                slice.items().stream()
                        .map(photo -> photo.withAuthor(nickname, 0))
                        .toList(),
                slice.nextCursor());
    }

    @PostMapping("/api/v1/admin/taster-reports/{accountId}/decision")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void decideTasterReport(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID accountId,
            @Valid @RequestBody DecisionRequest request) {
        reports.decide(accountId, request.decision(), AuthenticatedAccount.id(jwt));
    }

    /** status=OPEN은 확인 전 신청(먼저 온 순서), DONE은 처리 끝(최근 순서, q로 닉네임 찾기)입니다. 20줄씩 줍니다. */
    @GetMapping("/api/v1/admin/appeals")
    public AdminPage<AppealRow> appeals(
            @RequestParam(defaultValue = "OPEN") ListStatus status,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String q) {
        Map<String, Integer> counts = Map.of("OPEN", appeals.countOpen(), "DONE", appeals.countHandled(q));
        if (status == ListStatus.OPEN) {
            return AdminPage.of(
                    appeals.openAppeals(ListCursor.parseOr(cursor, ListCursor.OLDEST), AdminPage.PAGE_SIZE + 1),
                    row -> new ListCursor(row.requestedAt(), row.appealId()),
                    counts);
        }
        return AdminPage.of(
                appeals.handledAppeals(ListCursor.parseOr(cursor, ListCursor.NEWEST), q, AdminPage.PAGE_SIZE + 1),
                row -> new ListCursor(row.handledAt(), row.appealId()),
                counts);
    }

    @GetMapping("/api/v1/admin/appeals/{appealId}")
    public AppealDetail appeal(@PathVariable UUID appealId) {
        AppealDetail detail = appeals.detail(appealId);
        return detail.with(detail.lastDecision(), withPlaceNames(detail.reports()));
    }

    /** removeReportIds가 비었으면 받아들이지 않음, 있으면 고른 신고 지우기입니다. 둘 다 답변을 꼭 받습니다. */
    @PostMapping("/api/v1/admin/appeals/{appealId}/decision")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void decideAppeal(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID appealId,
            @Valid @RequestBody AppealDecisionRequest request) {
        appeals.decide(
                appealId,
                request.removeReportIds() == null ? List.of() : request.removeReportIds(),
                request.reply(),
                AuthenticatedAccount.id(jwt));
    }

    private List<ReportItem> withPlaceNames(List<ReportItem> items) {
        Map<UUID, String> names = places.placeNames(items.stream()
                .map(ReportItem::placeId)
                .filter(Objects::nonNull)
                .distinct()
                .toList());
        return items.stream()
                .map(item -> item.placeId() == null ? item : item.withPlaceName(names.get(item.placeId())))
                .toList();
    }

    public enum ListStatus {
        OPEN,
        DONE
    }

    /**
     * 맛객 신고 오른쪽 칸입니다. publicRecords는 장소 DB 값이고, photos는 장소·커뮤니티 DB 사진을 합친 "이 맛객의 사진" 첫 묶음입니다
     * (nextCursor가 있으면 화면이 "더 보기"로 /photos?cursor=를 부름).
     */
    public record TasterReportView(ReportedTasterDetail detail, int publicRecords, ListSlice<ModeratedPhoto> photos) {}

    public record DecisionRequest(@NotNull(message = "처리 방법을 골라 주세요.") ReportDecision decision) {}

    public record AppealDecisionRequest(
            List<UUID> removeReportIds, @Size(max = 500, message = "답변은 500자까지 적을 수 있어요.") String reply) {}
}
