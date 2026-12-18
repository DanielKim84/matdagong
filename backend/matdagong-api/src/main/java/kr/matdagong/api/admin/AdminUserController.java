package kr.matdagong.api.admin;

import static kr.matdagong.community.admin.UserAdminModels.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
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
    /** 처리 내역에 더하는 가린 사진 수입니다. */
    static final int HISTORY_PHOTO_LIMIT = 20;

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

    /** 오른쪽 상세입니다. 처리 내역은 신고·막기·이의 신청 처리, 자동 가림, 가린 사진을 최근 순서로 합칩니다. */
    @GetMapping("/api/v1/admin/users/{accountId}")
    public UserDetail user(@PathVariable UUID accountId) {
        UserDetail detail = users.detail(accountId);
        List<HistoryItem> history = new ArrayList<>(detail.history());
        List<ModeratedPhoto> photos = new ArrayList<>(placePhotos.blockedPhotosOf(accountId, HISTORY_PHOTO_LIMIT));
        photos.addAll(profilePhotos.blockedPhotosOf(accountId, HISTORY_PHOTO_LIMIT));
        for (ModeratedPhoto photo : photos) {
            history.add(new HistoryItem(
                    "PHOTO",
                    photo.kind().name(),
                    photo.block().reason().name(),
                    photo.block().memo(),
                    photo.block().adminId(),
                    photo.block().blockedAt()));
        }
        history.sort(Comparator.comparing(HistoryItem::at, Comparator.nullsLast(Comparator.reverseOrder())));
        return detail.with(places.publicRecordCount(accountId), List.copyOf(history));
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
