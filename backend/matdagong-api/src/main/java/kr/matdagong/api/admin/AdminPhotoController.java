package kr.matdagong.api.admin;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.media.ImageResponses;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.common.text.Texts;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.place.admin.PlacePhotoModeration;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "사진" 화면입니다. 장소 DB(기록·메뉴 사진)와 커뮤니티 DB(프로필·배경 사진)의 사진을 한 목록으로 합쳐 40장씩 줍니다.
 * 새 사진은 먼저 올라온 것부터(처리할 것), 가린 사진은 최근에 가린 것부터(처리 끝) 보여 줍니다. 관리자 토큰만 들어옵니다
 * (SecurityConfig.adminApiSecurity).
 */
@RestController
@RequestMapping("/api/v1/admin/photos")
public class AdminPhotoController {
    /** 한 번에 불러오는 사진 수입니다(관리자 시안 "40장씩 불러와요"). */
    static final int PAGE_SIZE = 40;

    /**
     * 최근 것부터 보는 사진 목록(가린 사진, 맛객 신고 "이 맛객의 사진" AdminTasterReportController)의 첫 위치입니다. 다른 관리자 목록의
     * 첫 위치(ListCursor.NEWEST, 아주 먼 미래)에 가장 뒤 종류를 붙인 것입니다.
     */
    static final PhotoCursor LATEST_FIRST =
            new PhotoCursor(ListCursor.NEWEST.at(), PhotoKind.RECORD, ListCursor.NEWEST.id());

    // 두 DB 목록을 DB와 같은 순서로 합칩니다(UPLOADED_ORDER는 맛객 신고 "이 맛객의 사진"도 뒤집어 씀). UUID는 Java
    // compareTo(부호 있는 비교)가 PostgreSQL(바이트 순)과 달라, 같은 시각에 함께 올린 사진(한 기록의 여러 장)이 섞이지 않도록
    // 글자 순서(소문자 16진수 = 바이트 순)로 비교합니다.
    static final Comparator<ModeratedPhoto> UPLOADED_ORDER = Comparator.comparing(
                    (ModeratedPhoto photo) -> photo.uploadedAt())
            .thenComparing(photo -> photo.kind().name())
            .thenComparing(photo -> photo.id().toString());
    private static final Comparator<ModeratedPhoto> BLOCKED_ORDER = Comparator.comparing(
                    (ModeratedPhoto photo) -> photo.block().blockedAt())
            .thenComparing(photo -> photo.kind().name())
            .thenComparing(photo -> photo.id().toString())
            .reversed();

    private final PlacePhotoModeration placePhotos;
    private final ProfilePhotoModeration profilePhotos;
    private final TasterDirectory tasters;

    public AdminPhotoController(
            PlacePhotoModeration placePhotos, ProfilePhotoModeration profilePhotos, TasterDirectory tasters) {
        this.placePhotos = placePhotos;
        this.profilePhotos = profilePhotos;
        this.tasters = tasters;
    }

    /**
     * status=NEW는 "여기까지 다 봤어요" 뒤에 올라온 사진(가리지 않은 것), BLOCKED는 가린 사진입니다. cursor는 앞 묶음의
     * lastPosition이고, 없으면 처음부터입니다.
     */
    @GetMapping
    public PhotoPage photos(
            @RequestParam(defaultValue = "NEW") PhotoStatus status, @RequestParam(required = false) String cursor) {
        PhotoCursor seenUntil = profilePhotos.seenUntil();
        boolean isNew = status == PhotoStatus.NEW;
        PhotoCursor from = cursor != null ? PhotoCursor.parse(cursor) : isNew ? seenUntil : LATEST_FIRST;

        List<ModeratedPhoto> merged = new ArrayList<>();
        if (isNew) {
            merged.addAll(placePhotos.newPhotos(from, PAGE_SIZE + 1));
            merged.addAll(profilePhotos.newPhotos(from, PAGE_SIZE + 1));
            merged.sort(UPLOADED_ORDER);
        } else {
            merged.addAll(placePhotos.blockedPhotos(from, PAGE_SIZE + 1));
            merged.addAll(profilePhotos.blockedPhotos(from, PAGE_SIZE + 1));
            merged.sort(BLOCKED_ORDER);
        }
        boolean hasMore = merged.size() > PAGE_SIZE;
        List<ModeratedPhoto> page = withAuthors(merged.subList(0, Math.min(PAGE_SIZE, merged.size())));
        String lastPosition = page.isEmpty()
                ? null
                : (isNew ? page.getLast().uploadedPosition() : page.getLast().blockedPosition()).encode();
        return new PhotoPage(
                page,
                lastPosition,
                hasMore,
                placePhotos.countNewPhotos(seenUntil) + profilePhotos.countNewPhotos(seenUntil),
                placePhotos.countBlockedPhotos() + profilePhotos.countBlockedPhotos(),
                PAGE_SIZE);
    }

    /** 새 사진을 position(화면에 불러온 마지막 사진)까지 다 본 것으로 남깁니다. */
    @PostMapping("/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markSeen(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SeenRequest request) {
        profilePhotos.markSeen(PhotoCursor.parse(request.position()), AuthenticatedAccount.id(jwt));
    }

    @PostMapping("/{kind}/{id}/block")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void block(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable PhotoKind kind,
            @PathVariable UUID id,
            @Valid @RequestBody BlockRequest request) {
        String memo = Texts.blankToNull(request.memo());
        if (request.reason() == PhotoBlockReason.OTHER && memo == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "기타 이유는 메모를 적어 주세요.");
        }
        UUID adminId = AuthenticatedAccount.id(jwt);
        if (isPlacePhoto(kind)) placePhotos.block(kind, id, request.reason(), memo, adminId);
        else profilePhotos.block(kind, id, request.reason(), memo, adminId);
    }

    @DeleteMapping("/{kind}/{id}/block")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@AuthenticationPrincipal Jwt jwt, @PathVariable PhotoKind kind, @PathVariable UUID id) {
        UUID adminId = AuthenticatedAccount.id(jwt);
        if (isPlacePhoto(kind)) placePhotos.unblock(kind, id, adminId);
        else profilePhotos.unblock(kind, id, adminId);
    }

    /** 가린 사진의 원본입니다. 사진 주소(/media)는 가린 뒤 "가려진 사진"을 주므로 관리자 화면은 여기서 원본을 받습니다. */
    @GetMapping("/{kind}/{id}/original")
    public ResponseEntity<byte[]> original(@PathVariable PhotoKind kind, @PathVariable UUID id) {
        return (isPlacePhoto(kind) ? placePhotos.original(kind, id) : profilePhotos.original(kind, id))
                .map(ImageResponses::original)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "사진을 찾을 수 없어요."));
    }

    private static boolean isPlacePhoto(PhotoKind kind) {
        return kind == PhotoKind.RECORD || kind == PhotoKind.MENU;
    }

    /** 장소 DB 사진에도 커뮤니티 DB의 닉네임과 확인 전 불법·음란 사진 신고 수를 붙입니다. */
    private List<ModeratedPhoto> withAuthors(List<ModeratedPhoto> photos) {
        Set<UUID> accountIds = new HashSet<>();
        photos.forEach(photo -> accountIds.add(photo.accountId()));
        Map<UUID, String> nicknames = tasters.nicknames(accountIds);
        Map<UUID, Integer> reports = profilePhotos.illegalPhotoReports(accountIds);
        return photos.stream()
                .map(photo -> photo.withAuthor(
                        nicknames.getOrDefault(photo.accountId(), "탈퇴한 맛객"),
                        reports.getOrDefault(photo.accountId(), 0)))
                .toList();
    }

    public enum PhotoStatus {
        NEW,
        BLOCKED
    }

    /**
     * 사진 한 묶음입니다. lastPosition은 다음 묶음 요청(cursor)과 "여기까지 다 봤어요"에 그대로 씁니다. newCount·blockedCount는
     * 위쪽 칩의 전체 수이고, pageSize는 한 번에 불러오는 수입니다(화면 "40장씩 불러와요" 안내).
     */
    public record PhotoPage(
            List<ModeratedPhoto> items,
            String lastPosition,
            boolean hasMore,
            int newCount,
            int blockedCount,
            int pageSize) {}

    public record SeenRequest(@NotNull(message = "본 위치가 없어요.") String position) {}

    public record BlockRequest(
            @NotNull(message = "가리는 이유를 골라 주세요.") PhotoBlockReason reason,
            @Size(max = 300, message = "메모는 300자까지 적을 수 있어요.") String memo) {}
}
