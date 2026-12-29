package kr.matdagong.place.admin;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.media.ImageResponses.ImageData;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.PhotoModeration;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlock;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.media.PlaceMediaUrls;
import kr.matdagong.place.media.PlacePhotoService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 사진 목록 중 장소 DB의 기록 사진(RECORD)·메뉴 사진(MENU)을 읽고 가리거나 되돌립니다. 커뮤니티 DB의 프로필·배경 사진과
 * 합치는 일은 matdagong-api AdminPhotoController가 하므로, 목록 순서는 PhotoModeration의 (시각, 종류, ID) 규칙을 그대로 따릅니다.
 *
 * <p>새 사진은 다른 사람에게 보이는 사진만 봅니다(공개 기록). 기록을 나중에 공개했으면 공개한 시각에 올라온 것으로 봅니다. 그 시각은
 * 사진 줄의 shown_at · photo_shown_at에 적혀 있고(PlaceRecordService.markPhotosShown), 새 사진 수·목록은 그 칸의 색인으로 찾습니다(V1_9).
 */
@Service
public class PlacePhotoModeration {
    /**
     * 두 종류 사진을 같은 칸으로 모읍니다. kind 문자열은 PhotoKind 이름과 같아야 합니다(같은 시각끼리의 순서). 공개된 적 없는 기록의
     * 사진(가린 사진 목록에만 나옴)은 올린 시각을 보여 줍니다.
     */
    private static final String PHOTOS =
            """
            SELECT 'RECORD' AS kind, p.photo_id AS id, r.account_id, pl.place_name, r.visibility,
                   COALESCE(p.shown_at, p.reg_dt) AS uploaded_at,
                   p.blocked_at, p.blocked_by, p.block_reason, p.block_memo
            FROM restaurant_record_photos p
            JOIN restaurant_records r ON r.record_id = p.record_id
            JOIN restaurant_places pl ON pl.place_id = r.place_id
            UNION ALL
            SELECT 'MENU', m.menu_id, r.account_id, pl.place_name, r.visibility,
                   COALESCE(m.photo_shown_at, m.photo_reg_dt),
                   m.photo_blocked_at, m.photo_blocked_by, m.photo_block_reason, m.photo_block_memo
            FROM restaurant_record_menus m
            JOIN restaurant_records r ON r.record_id = m.record_id
            JOIN restaurant_places pl ON pl.place_id = r.place_id
            """;

    /**
     * 새 사진을 표마다 색인(보이기 시작한 시각, ID)으로 찾는 조건입니다. 시각 조건을 따로 한 번 더 두는 것은 가운데에 종류 상수가 낀 줄 비교만으로는
     * 색인 범위를 잡지 못하기 때문입니다. %s 자리는 목록이면 "ORDER BY … LIMIT ?", 수를 셀 때는 빈 칸입니다.
     */
    private static final String NEW_RECORD_PHOTOS =
            """
            SELECT 'RECORD' AS kind, p.photo_id AS id, r.account_id, pl.place_name, r.visibility,
                   p.shown_at AS uploaded_at, p.blocked_at, p.blocked_by, p.block_reason, p.block_memo
            FROM restaurant_record_photos p
            JOIN restaurant_records r ON r.record_id = p.record_id
            JOIN restaurant_places pl ON pl.place_id = r.place_id
            WHERE r.visibility = 'PUBLIC' AND p.blocked_at IS NULL
              AND p.shown_at >= ? AND (p.shown_at, 'RECORD', p.photo_id) > (?, ?, ?)
            """;

    private static final String NEW_MENU_PHOTOS =
            """
            SELECT 'MENU' AS kind, m.menu_id AS id, r.account_id, pl.place_name, r.visibility,
                   m.photo_shown_at AS uploaded_at, m.photo_blocked_at AS blocked_at, m.photo_blocked_by AS blocked_by,
                   m.photo_block_reason AS block_reason, m.photo_block_memo AS block_memo
            FROM restaurant_record_menus m
            JOIN restaurant_records r ON r.record_id = m.record_id
            JOIN restaurant_places pl ON pl.place_id = r.place_id
            WHERE r.visibility = 'PUBLIC' AND m.photo_blocked_at IS NULL
              AND m.photo_shown_at >= ? AND (m.photo_shown_at, 'MENU', m.menu_id) > (?, ?, ?)
            """;

    private static final RowMapper<ModeratedPhoto> PHOTO_MAPPER = (rs, row) -> {
        PhotoKind kind = PhotoKind.valueOf(rs.getString("kind"));
        UUID id = rs.getObject("id", UUID.class);
        return new ModeratedPhoto(
                kind,
                id,
                rs.getObject("account_id", UUID.class),
                null,
                rs.getString("place_name"),
                JdbcTimes.instant(rs, "uploaded_at"),
                kind == PhotoKind.RECORD ? PlaceMediaUrls.recordPhoto(id) : PlaceMediaUrls.menuPhoto(id),
                0,
                PhotoBlock.from(rs));
    };

    private final JdbcTemplate jdbc;
    private final PlacePhotoService photos;

    public PlacePhotoModeration(@PlaceDatabase JdbcTemplate jdbc, PlacePhotoService photos) {
        this.jdbc = jdbc;
        this.photos = photos;
    }

    /** after 다음(올린 시각 순)의 새 사진을 limit장까지 돌려줍니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> newPhotos(PhotoCursor after, int limit) {
        // 표마다 앞에서 limit장씩만 꺼낸 뒤 합쳐 다시 줄 세웁니다(합친 앞 limit장은 반드시 그 안에 있음).
        Object[] cursor = {after.atUtc(), after.atUtc(), after.kind().name(), after.id(), limit};
        return jdbc.query(
                "SELECT * FROM ((" + NEW_RECORD_PHOTOS + " ORDER BY p.shown_at, p.photo_id LIMIT ?) UNION ALL ("
                        + NEW_MENU_PHOTOS + " ORDER BY m.photo_shown_at, m.menu_id LIMIT ?)) x"
                        + " ORDER BY uploaded_at, kind, id LIMIT ?",
                PHOTO_MAPPER,
                cursor[0],
                cursor[1],
                cursor[2],
                cursor[3],
                cursor[4],
                cursor[0],
                cursor[1],
                cursor[2],
                cursor[3],
                cursor[4],
                limit);
    }

    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public int countNewPhotos(PhotoCursor after) {
        return jdbc.queryForObject(
                "SELECT (SELECT count(*) FROM (" + NEW_RECORD_PHOTOS + ") a) + (SELECT count(*) FROM ("
                        + NEW_MENU_PHOTOS + ") b)",
                Integer.class,
                after.atUtc(),
                after.atUtc(),
                after.kind().name(),
                after.id(),
                after.atUtc(),
                after.atUtc(),
                after.kind().name(),
                after.id());
    }

    /** before 다음(가린 시각 최신순)의 가린 사진을 limit장까지 돌려줍니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> blockedPhotos(PhotoCursor before, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS + ") x WHERE " + PhotoModeration.BLOCKED_BEFORE,
                PHOTO_MAPPER,
                before.atUtc(),
                before.kind().name(),
                before.id(),
                limit);
    }

    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public int countBlockedPhotos() {
        return jdbc.queryForObject(
                """
                SELECT (SELECT count(*) FROM restaurant_record_photos WHERE blocked_at IS NOT NULL)
                     + (SELECT count(*) FROM restaurant_record_menus WHERE photo_blocked_at IS NOT NULL)
                """,
                Integer.class);
    }

    /**
     * 맛객 한 명의 다른 사람에게 보이는 사진(공개 기록)을 before보다 뒤(올린 시각 최신순, 종류, ID)부터 limit장까지 줍니다(맛객 신고 화면 "이 맛객의 사진", 장소·
     * 프로필 사진을 matdagong-api AdminTasterReportController가 같은 순서로 합쳐 나눠 줌).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> photosOf(UUID accountId, PhotoCursor before, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS + ") x WHERE visibility = 'PUBLIC' AND account_id = ? AND "
                        + PhotoModeration.UPLOADED_BEFORE,
                PHOTO_MAPPER,
                accountId,
                before.atUtc(),
                before.kind().name(),
                before.id(),
                limit);
    }

    /**
     * 이 맛객의 가린 사진을 before보다 뒤(가린 시각 최신순, 종류, ID)부터 limit장까지 줍니다. 관리자 "사용자 관리" 처리 내역에
     * 씁니다(matdagong-api AdminUserController가 관리 기록과 합쳐 나눠 줌, UserAdminModels.HistoryCursor).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ModeratedPhoto> blockedPhotosOf(UUID accountId, PhotoCursor before, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + PHOTOS + ") x WHERE account_id = ? AND " + PhotoModeration.BLOCKED_BEFORE,
                PHOTO_MAPPER,
                accountId,
                before.atUtc(),
                before.kind().name(),
                before.id(),
                limit);
    }

    /** 사진을 가립니다. 이미 가린 사진이면 409입니다. 가린 일은 처리 기록에도 남깁니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void block(PhotoKind kind, UUID id, PhotoBlockReason reason, String memo, UUID adminId) {
        String sql = kind == PhotoKind.RECORD
                ? """
                  UPDATE restaurant_record_photos
                  SET blocked_at = now(), blocked_by = ?, block_reason = ?, block_memo = ?
                  WHERE photo_id = ? AND blocked_at IS NULL
                  """
                : """
                  UPDATE restaurant_record_menus
                  SET photo_blocked_at = now(), photo_blocked_by = ?, photo_block_reason = ?, photo_block_memo = ?
                  WHERE menu_id = ? AND photo_blocked_at IS NULL
                  """;
        if (jdbc.update(sql, adminId, reason.name(), memo, id) == 0) {
            throw blockedState(kind, id)
                    ? new ResponseStatusException(HttpStatus.CONFLICT, "이미 가린 사진이에요.")
                    : notFound();
        }
        AdminActionLogs.write(jdbc, adminId, "PHOTO_BLOCK", kind.name(), id, reason.name(), memo);
    }

    /** 가린 사진을 되돌립니다. 가리지 않은 사진이면 409입니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void unblock(PhotoKind kind, UUID id, UUID adminId) {
        String sql = kind == PhotoKind.RECORD
                ? """
                  UPDATE restaurant_record_photos
                  SET blocked_at = NULL, blocked_by = NULL, block_reason = NULL, block_memo = NULL
                  WHERE photo_id = ? AND blocked_at IS NOT NULL
                  """
                : """
                  UPDATE restaurant_record_menus
                  SET photo_blocked_at = NULL, photo_blocked_by = NULL, photo_block_reason = NULL, photo_block_memo = NULL
                  WHERE menu_id = ? AND photo_blocked_at IS NOT NULL
                  """;
        if (jdbc.update(sql, id) == 0) {
            throw blockedState(kind, id)
                    ? notFound()
                    : new ResponseStatusException(HttpStatus.CONFLICT, "가린 사진이 아니에요.");
        }
        AdminActionLogs.write(jdbc, adminId, "PHOTO_UNBLOCK", kind.name(), id, null, null);
    }

    /** 가린 사진도 관리자는 원본을 봅니다(관리자 API). */
    public Optional<ImageData> original(PhotoKind kind, UUID id) {
        return (kind == PhotoKind.RECORD ? photos.findPhoto(id) : photos.findMenuPhoto(id))
                .map(photo -> new ImageData(photo.bytes(), photo.mimeType()));
    }

    /** 사진이 있으면 가렸는지를, 없으면 404를 줍니다. */
    private boolean blockedState(PhotoKind kind, UUID id) {
        return (kind == PhotoKind.RECORD ? photos.isPhotoBlocked(id) : photos.isMenuPhotoBlocked(id))
                .orElseThrow(PlacePhotoModeration::notFound);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "사진을 찾을 수 없어요.");
    }
}
