package kr.matdagong.community.admin;

import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.media.ImageResponses.ImageData;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlock;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileImageService;
import kr.matdagong.community.profile.ProfileMediaUrls;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 사진 목록 중 커뮤니티 DB의 프로필 사진(AVATAR)·배경 사진(COVER)을 읽고 가리거나 되돌립니다. 장소 DB 사진과 합치는
 * 일과 순서 규칙은 장소 모듈 PlacePhotoModeration과 같습니다. 새 사진을 어디까지 봤는지(admin_review_marks)와 목록에 붙일
 * 닉네임·불법 사진 신고 수도 이 DB에 있어 여기서 읽습니다.
 *
 * <p>프로필 사진의 ID는 사진 번호(user_profiles.profile_img_id)입니다. 사진을 바꾸면 새 번호라 가림도 풀립니다(ProfileImageService).
 */
@Service
public class ProfilePhotoModeration {
    private static final String PHOTOS_QUEUE = "PHOTOS";

    /** 두 종류 사진을 같은 칸으로 모읍니다. kind 문자열은 PhotoKind 이름과 같아야 합니다(같은 시각끼리의 순서). */
    private static final String PHOTOS =
            """
            SELECT 'AVATAR' AS kind, u.profile_img_id AS id, u.account_id, u.profile_img_reg_dt AS uploaded_at,
                   u.profile_img_blocked_at AS blocked_at, u.profile_img_blocked_by AS blocked_by,
                   u.profile_img_block_reason AS block_reason, u.profile_img_block_memo AS block_memo
            FROM user_profiles u
            WHERE u.profile_img_id IS NOT NULL
            UNION ALL
            SELECT 'COVER', c.photo_id, c.account_id, c.reg_dt, c.blocked_at, c.blocked_by, c.block_reason, c.block_memo
            FROM user_profile_cover_photos c
            """;

    private static final String NEW_FILTER = "blocked_at IS NULL AND (uploaded_at, kind, id) > (?, ?, ?)";

    private static final RowMapper<ModeratedPhoto> PHOTO_MAPPER = (rs, row) -> {
        PhotoKind kind = PhotoKind.valueOf(rs.getString("kind"));
        UUID id = rs.getObject("id", UUID.class);
        UUID accountId = rs.getObject("account_id", UUID.class);
        String reason = rs.getString("block_reason");
        PhotoBlock block = reason == null
                ? null
                : new PhotoBlock(
                        PhotoBlockReason.valueOf(reason),
                        rs.getString("block_memo"),
                        rs.getObject("blocked_by", UUID.class),
                        JdbcTimes.instant(rs, "blocked_at"));
        return new ModeratedPhoto(
                kind,
                id,
                accountId,
                null,
                null,
                JdbcTimes.instant(rs, "uploaded_at"),
                kind == PhotoKind.AVATAR
                        ? ProfileMediaUrls.avatar(accountId, id)
                        : ProfileMediaUrls.coverPhoto(accountId, id),
                0,
                block);
    };

    /** 아직 아무것도 보지 않았을 때의 위치입니다(모든 사진이 새 사진). */
    public static final PhotoCursor FIRST = new PhotoCursor(Instant.EPOCH, PhotoKind.AVATAR, new UUID(0, 0));

    private final JdbcTemplate jdbc;
    private final ProfileImageService images;

    public ProfilePhotoModeration(@CommunityDatabase JdbcTemplate jdbc, ProfileImageService images) {
        this.jdbc = jdbc;
        this.images = images;
    }

    /** "여기까지 다 봤어요"로 남긴 위치입니다. 누른 적이 없으면 FIRST입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public PhotoCursor seenUntil() {
        return jdbc
                .query(
                        "SELECT seen_at, seen_kind, seen_id FROM admin_review_marks WHERE queue_cd = ?",
                        (rs, row) -> new PhotoCursor(
                                JdbcTimes.instant(rs, "seen_at"),
                                PhotoKind.valueOf(rs.getString("seen_kind")),
                                rs.getObject("seen_id", UUID.class)),
                        PHOTOS_QUEUE)
                .stream()
                .findFirst()
                .orElse(FIRST);
    }

    /**
     * 새 사진을 position까지 다 본 것으로 남깁니다. 여러 관리자가 같이 쓰는 표시라, 다른 관리자가 이미 더 뒤까지 봤으면 앞으로
     * 되돌리지 않습니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void markSeen(PhotoCursor position, UUID adminId) {
        jdbc.update(
                """
                INSERT INTO admin_review_marks (queue_cd, seen_at, seen_kind, seen_id, admin_id)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (queue_cd) DO UPDATE
                SET seen_at = excluded.seen_at, seen_kind = excluded.seen_kind, seen_id = excluded.seen_id,
                    admin_id = excluded.admin_id, upd_dt = now()
                WHERE (admin_review_marks.seen_at, admin_review_marks.seen_kind, admin_review_marks.seen_id)
                    < (excluded.seen_at, excluded.seen_kind, excluded.seen_id)
                """,
                PHOTOS_QUEUE,
                position.atUtc(),
                position.kind().name(),
                position.id(),
                adminId);
        AdminActionLogs.write(jdbc, adminId, "PHOTOS_SEEN", position.kind().name(), position.id(), null, null);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> newPhotos(PhotoCursor after, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS + ") x WHERE " + NEW_FILTER + " ORDER BY uploaded_at, kind, id LIMIT ?",
                PHOTO_MAPPER,
                after.atUtc(),
                after.kind().name(),
                after.id(),
                limit);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countNewPhotos(PhotoCursor after) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM (" + PHOTOS + ") x WHERE " + NEW_FILTER,
                Integer.class,
                after.atUtc(),
                after.kind().name(),
                after.id());
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> blockedPhotos(PhotoCursor before, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS + ") x WHERE blocked_at IS NOT NULL AND (blocked_at, kind, id) < (?, ?, ?)"
                        + " ORDER BY blocked_at DESC, kind DESC, id DESC LIMIT ?",
                PHOTO_MAPPER,
                before.atUtc(),
                before.kind().name(),
                before.id(),
                limit);
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public int countBlockedPhotos() {
        return jdbc.queryForObject(
                """
                SELECT (SELECT count(*) FROM user_profiles WHERE profile_img_blocked_at IS NOT NULL)
                     + (SELECT count(*) FROM user_profile_cover_photos WHERE blocked_at IS NOT NULL)
                """,
                Integer.class);
    }

    /** 두 DB의 사진 목록에 붙일 닉네임입니다. 탈퇴해 프로필이 없으면 빠집니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Map<UUID, String> nicknames(Collection<UUID> accountIds) {
        Map<UUID, String> names = new HashMap<>();
        if (accountIds.isEmpty()) return names;
        jdbc.query(
                "SELECT account_id, nickname FROM user_profiles WHERE account_id = ANY(?::uuid[])",
                rs -> {
                    names.put(rs.getObject("account_id", UUID.class), rs.getString("nickname"));
                },
                (Object) accountIds.toArray(UUID[]::new));
        return names;
    }

    /** 확인 전 불법·음란 사진 신고 수입니다. 그 맛객의 사진 카드에 "불법·음란 신고" 표시를 붙입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Map<UUID, Integer> illegalPhotoReports(Collection<UUID> accountIds) {
        Map<UUID, Integer> counts = new HashMap<>();
        if (accountIds.isEmpty()) return counts;
        jdbc.query(
                """
                SELECT target_account_id, count(*) AS reports FROM taster_reports
                WHERE target_account_id = ANY(?::uuid[]) AND reason = 'ILLEGAL_PHOTO' AND status = 'PENDING'
                GROUP BY target_account_id
                """,
                rs -> {
                    counts.put(rs.getObject("target_account_id", UUID.class), rs.getInt("reports"));
                },
                (Object) accountIds.toArray(UUID[]::new));
        return counts;
    }

    /** 맛객 한 명의 사진을 최근에 올린 것부터 limit장까지 줍니다(맛객 신고 화면 "이 맛객의 사진"). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> photosOf(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS + ") x WHERE account_id = ? ORDER BY uploaded_at DESC, kind, id LIMIT ?",
                PHOTO_MAPPER,
                accountId,
                limit);
    }

    /** 이 맛객의 가린 사진(최근 가린 순서)입니다. 관리자 "사용자 관리" 처리 내역에 씁니다(AdminUserController). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> blockedPhotosOf(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS
                        + ") x WHERE account_id = ? AND blocked_at IS NOT NULL ORDER BY blocked_at DESC, kind, id LIMIT ?",
                PHOTO_MAPPER,
                accountId,
                limit);
    }

    /** 사진을 가립니다. 이미 가린 사진이면 409입니다. 가린 일은 처리 기록에도 남깁니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void block(PhotoKind kind, UUID id, PhotoBlockReason reason, String memo, UUID adminId) {
        String sql = kind == PhotoKind.AVATAR
                ? """
                  UPDATE user_profiles
                  SET profile_img_blocked_at = now(), profile_img_blocked_by = ?, profile_img_block_reason = ?,
                      profile_img_block_memo = ?
                  WHERE profile_img_id = ? AND profile_img_blocked_at IS NULL
                  """
                : """
                  UPDATE user_profile_cover_photos
                  SET blocked_at = now(), blocked_by = ?, block_reason = ?, block_memo = ?
                  WHERE photo_id = ? AND blocked_at IS NULL
                  """;
        if (jdbc.update(sql, adminId, reason.name(), memo, id) == 0) {
            throw blockedState(kind, id)
                    ? new ResponseStatusException(HttpStatus.CONFLICT, "이미 가린 사진이에요.")
                    : notFound();
        }
        AdminActionLogs.write(jdbc, adminId, "PHOTO_BLOCK", kind.name(), id, reason.name(), memo);
    }

    /** 가린 사진을 되돌립니다. 가리지 않은 사진이면 409입니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void unblock(PhotoKind kind, UUID id, UUID adminId) {
        String sql = kind == PhotoKind.AVATAR
                ? """
                  UPDATE user_profiles
                  SET profile_img_blocked_at = NULL, profile_img_blocked_by = NULL, profile_img_block_reason = NULL,
                      profile_img_block_memo = NULL
                  WHERE profile_img_id = ? AND profile_img_blocked_at IS NOT NULL
                  """
                : """
                  UPDATE user_profile_cover_photos
                  SET blocked_at = NULL, blocked_by = NULL, block_reason = NULL, block_memo = NULL
                  WHERE photo_id = ? AND blocked_at IS NOT NULL
                  """;
        if (jdbc.update(sql, id) == 0) {
            throw blockedState(kind, id)
                    ? notFound()
                    : new ResponseStatusException(HttpStatus.CONFLICT, "가린 사진이 아니에요.");
        }
        AdminActionLogs.write(jdbc, adminId, "PHOTO_UNBLOCK", kind.name(), id, null, null);
    }

    /** 가린 사진도 관리자는 원본을 봅니다(관리자 API). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Optional<ImageData> original(PhotoKind kind, UUID id) {
        UUID accountId = owner(kind, id).orElse(null);
        if (accountId == null) return Optional.empty();
        return (kind == PhotoKind.AVATAR ? images.findAvatar(accountId, id) : images.findCoverPhoto(accountId, id))
                .map(image -> new ImageData(image.data(), image.mimeType()));
    }

    private Optional<UUID> owner(PhotoKind kind, UUID id) {
        String sql = kind == PhotoKind.AVATAR
                ? "SELECT account_id FROM user_profiles WHERE profile_img_id = ?"
                : "SELECT account_id FROM user_profile_cover_photos WHERE photo_id = ?";
        return jdbc.query(sql, (rs, row) -> rs.getObject(1, UUID.class), id).stream()
                .findFirst();
    }

    /** 사진이 있으면 가렸는지를, 없으면 404를 줍니다. */
    private boolean blockedState(PhotoKind kind, UUID id) {
        UUID accountId = owner(kind, id).orElseThrow(ProfilePhotoModeration::notFound);
        return (kind == PhotoKind.AVATAR
                        ? images.isAvatarBlocked(accountId, id)
                        : images.isCoverPhotoBlocked(accountId, id))
                .orElseThrow(ProfilePhotoModeration::notFound);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "사진을 찾을 수 없어요.");
    }
}
