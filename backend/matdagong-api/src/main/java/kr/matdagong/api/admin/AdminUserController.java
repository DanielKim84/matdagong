package kr.matdagong.api.admin;

import static kr.matdagong.community.admin.UserAdminModels.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.community.admin.UserAdministration;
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

/**
 * 다공 관리자 "사용자 관리"·"사용자 현황"입니다. 맛객 정보는 커뮤니티 DB, 공개 기록 수·기록 사진 가림은 장소 DB라 두 모듈 밖인
 * 이곳에서 합칩니다. 로그인 막기는 공통 로그인 서버가 하고, 관리자 서버(dagong-admin AdminUserController)가 그 뒤에 이곳의
 * block·unblock을 불러 맛다공 안에서 가립니다. 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 */
@RestController
public class AdminUserController {
    private final UserAdministration users;
    private final PlaceAdminLookups places;
    private final PlacePhotoModeration placePhotos;
    private final ProfilePhotoModeration profilePhotos;

    public AdminUserController(
            UserAdministration users,
            PlaceAdminLookups places,
            PlacePhotoModeration placePhotos,
            ProfilePhotoModeration profilePhotos) {
        this.users = users;
        this.places = places;
        this.placePhotos = placePhotos;
        this.profilePhotos = profilePhotos;
    }

    /**
     * 가입한 맛객 목록(최근 가입 순서, 20줄씩)입니다. q는 닉네임 일부, ids는 관리자 화면이 공통 로그인 서버에서 이메일로 찾은 계정입니다.
     * counts는 칩마다(ALL·HIDDEN·BLOCKED) 찾는 조건에 맞는 수입니다.
     */
    @GetMapping("/api/v1/admin/users")
    public AdminPage<UserRow> users(
            @RequestParam(defaultValue = "ALL") UserFilter filter,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) List<UUID> ids) {
        return AdminPage.of(
                users.users(filter, q, ids, ListCursor.parseOr(cursor, ListCursor.NEWEST), AdminPage.PAGE_SIZE + 1),
                row -> new ListCursor(row.joinedAt(), row.accountId()),
                users.counts(q, ids));
    }

    /**
     * 오른쪽 상세입니다. history는 처리 내역(신고·막기·이의 신청 처리, 자동 가림, 가린 사진) 첫 묶음이고, 다음 묶음은
     * {@link #history}로 받습니다.
     */
    @GetMapping("/api/v1/admin/users/{accountId}")
    public UserDetail user(@PathVariable UUID accountId) {
        UserDetail detail = users.detail(accountId);
        return detail.with(places.publicRecordCount(accountId), historyOf(accountId, HistoryCursor.FIRST));
    }

    /** 처리 내역 다음 묶음입니다. cursor는 앞 묶음의 nextCursor(HistoryCursor)입니다. */
    @GetMapping("/api/v1/admin/users/{accountId}/history")
    public ListSlice<HistoryItem> history(@PathVariable UUID accountId, @RequestParam String cursor) {
        return historyOf(accountId, HistoryCursor.parseOr(cursor));
    }

    /**
     * 커뮤니티 DB의 관리 기록·자동 가림과 두 DB의 가린 사진을 최근 순서로 합쳐 20줄 한 묶음을 자릅니다. 세 출처 모두 before 뒤로 묶음
     * 크기+1줄씩 읽고 합친 뒤 다시 줄 세우므로, 묶음 마지막 줄의 위치에서 이어 읽으면 출처가 섞여도 순서가 맞습니다(HistoryCursor).
     * 관리자 화면(dagong-admin UsersView)은 여기에 공통 로그인 서버의 관리자 권한 주기·빼기 기록을 더 끼워 넣습니다.
     */
    private ListSlice<HistoryItem> historyOf(UUID accountId, HistoryCursor before) {
        int fetch = AdminPage.PAGE_SIZE + 1;
        List<HistoryEntry> merged = new ArrayList<>(users.history(accountId, before, fetch));
        PhotoCursor photosBefore = before.photosBefore();
        List<ModeratedPhoto> photos = new ArrayList<>(placePhotos.blockedPhotosOf(accountId, photosBefore, fetch));
        photos.addAll(profilePhotos.blockedPhotosOf(accountId, photosBefore, fetch));
        for (ModeratedPhoto photo : photos) {
            merged.add(new HistoryEntry(
                    HistoryCursor.of(photo),
                    new HistoryItem(
                            "PHOTO",
                            photo.kind().name(),
                            photo.block().reason().name(),
                            photo.block().memo(),
                            photo.block().adminId(),
                            photo.block().blockedAt())));
        }
        merged.sort(HistoryCursor.LATEST_FIRST);
        ListSlice<HistoryEntry> slice = ListSlice.of(
                merged, AdminPage.PAGE_SIZE, entry -> entry.position().encode());
        return new ListSlice<>(slice.items().stream().map(HistoryEntry::item).toList(), slice.nextCursor());
    }

    /** scope는 공통 로그인 서버에서 막은 범위(MATDAGONG·ALL)로, 처리 내역에 그대로 보입니다. */
    public record BlockRequest(
            @NotBlank(message = "막을 범위를 골라 주세요.") @Pattern(regexp = "MATDAGONG|ALL", message = "막을 범위를 골라 주세요.")
                    String scope,
            @NotBlank(message = "막는 이유를 적어 주세요.") @Size(max = 500, message = "막는 이유는 500자까지 적을 수 있어요.")
                    String reason) {}

    @PostMapping("/api/v1/admin/users/{accountId}/block")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void block(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID accountId, @Valid @RequestBody BlockRequest request) {
        users.block(accountId, request.scope(), request.reason().strip(), AuthenticatedAccount.id(jwt));
    }

    @PostMapping("/api/v1/admin/users/{accountId}/unblock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID accountId) {
        users.unblock(accountId, AuthenticatedAccount.id(jwt));
    }

    /** 사용자 현황 숫자입니다. 관리자 화면이 1분마다 다시 부릅니다. */
    @GetMapping("/api/v1/admin/user-stats")
    public UserStats stats() {
        return users.stats();
    }
}
