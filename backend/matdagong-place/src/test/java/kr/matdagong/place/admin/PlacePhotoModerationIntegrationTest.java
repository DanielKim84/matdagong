package kr.matdagong.place.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.media.PlacePhotoService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 관리자 사진 목록(새 사진·가린 사진)의 순서·공개 기준과 가리기·되돌리기를 실제 스키마로 검증합니다. */
class PlacePhotoModerationIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID AUTHOR = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");
    private static final PhotoCursor FIRST = new PhotoCursor(Instant.EPOCH, PhotoKind.AVATAR, new UUID(0, 0));
    private static final PhotoCursor BLOCKED_FIRST =
            new PhotoCursor(Instant.parse("9999-01-01T00:00:00Z"), PhotoKind.RECORD, new UUID(-1, -1));
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00};

    private PlacePhotoService photoService;
    private PlacePhotoModeration photos;
    private UUID publicRecord;
    private UUID privateRecord;

    @BeforeEach
    void setUp() {
        truncate(
                "admin_action_logs, restaurant_record_menus, restaurant_record_photos, restaurant_records, restaurant_places");
        photoService = new PlacePhotoService(jdbc);
        photos = new PlacePhotoModeration(jdbc, photoService);
        UUID placeId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_places (place_id, provider_place_id, place_name, category, address, latitude, longitude)
                VALUES (?, '1001', '국밥집', '한식', '서울 중구 을지로 1', 37.566, 126.991)
                """,
                placeId);
        publicRecord = record(placeId, AUTHOR, "PUBLIC", "2026-12-01T10:00:00Z");
        privateRecord = record(placeId, UUID.randomUUID(), "PRIVATE", null);
    }

    @Test
    void 새_사진은_공개_기록만_올린_순서로_주고_같은_시각에_올린_사진도_다음_묶음에서_빠지거나_겹치지_않는다() {
        UUID a = photo(publicRecord, 0, "2026-12-02T09:00:00Z");
        UUID b = photo(publicRecord, 1, "2026-12-02T09:00:00Z");
        UUID menu = menu(publicRecord, "2026-12-03T09:00:00Z");
        photo(privateRecord, 0, "2026-12-02T08:00:00Z");

        var first = photos.newPhotos(FIRST, 2);
        var rest = photos.newPhotos(first.getLast().uploadedPosition(), 2);

        assertThat(first).extracting(ModeratedPhoto::id).containsExactlyInAnyOrder(a, b);
        assertThat(rest).extracting(ModeratedPhoto::id).containsExactly(menu);
        assertThat(first.getFirst().placeName()).isEqualTo("국밥집");
        assertThat(photos.countNewPhotos(FIRST)).isEqualTo(3);
        assertThat(photos.countNewPhotos(first.getLast().uploadedPosition())).isEqualTo(1);
    }

    @Test
    void 기록을_나중에_공개하면_공개한_시각에_올라온_사진으로_본다() {
        UUID early = photo(publicRecord, 0, "2026-11-20T09:00:00Z");

        assertThat(photos.newPhotos(FIRST, 1).getFirst().uploadedAt()).isEqualTo(Instant.parse("2026-12-01T10:00:00Z"));
        assertThat(photos.newPhotos(FIRST, 1)).extracting(ModeratedPhoto::id).containsExactly(early);
    }

    @Test
    void 가린_사진은_새_사진에서_빠지고_가린_사진_목록에_오며_되돌릴_수_있고_처리_기록이_남는다() {
        UUID kept = photo(publicRecord, 0, "2026-12-02T09:00:00Z");
        UUID menu = menu(publicRecord, "2026-12-03T09:00:00Z");

        photos.block(PhotoKind.MENU, menu, PhotoBlockReason.ADVERTISING, "가게와 관계없는 홍보", ADMIN);

        assertThat(photos.newPhotos(FIRST, 10)).extracting(ModeratedPhoto::id).containsExactly(kept);
        var blocked = photos.blockedPhotos(BLOCKED_FIRST, 10);
        assertThat(blocked).extracting(ModeratedPhoto::id).containsExactly(menu);
        assertThat(blocked.getFirst().block().reason()).isEqualTo(PhotoBlockReason.ADVERTISING);
        assertThat(blocked.getFirst().block().adminId()).isEqualTo(ADMIN);
        assertThat(photoService.isMenuPhotoBlocked(menu)).contains(true);
        assertThat(photos.countBlockedPhotos()).isEqualTo(1);
        assertThat(photos.original(PhotoKind.MENU, menu)).isPresent();
        assertThatThrownBy(() -> photos.block(PhotoKind.MENU, menu, PhotoBlockReason.ILLEGAL, null, ADMIN))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
        assertThatThrownBy(
                        () -> photos.block(PhotoKind.RECORD, UUID.randomUUID(), PhotoBlockReason.ILLEGAL, null, ADMIN))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));

        photos.unblock(PhotoKind.MENU, menu, ADMIN);

        assertThat(photoService.isMenuPhotoBlocked(menu)).contains(false);
        assertThat(photos.countBlockedPhotos()).isZero();
        assertThat(jdbc.queryForList(
                        "SELECT action_cd FROM admin_action_logs ORDER BY reg_dt, action_cd", String.class))
                .containsExactly("PHOTO_BLOCK", "PHOTO_UNBLOCK");
    }

    private UUID record(UUID placeId, UUID accountId, String visibility, String publishedAt) {
        UUID recordId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_records (record_id, place_id, account_id, author_name, reason, visibility, first_published_at)
                VALUES (?, ?, ?, '맛객', '맛있어요', ?, ?::timestamptz)
                """,
                recordId,
                placeId,
                accountId,
                visibility,
                publishedAt);
        return recordId;
    }

    private UUID photo(UUID recordId, int sortNo, String uploadedAt) {
        UUID photoId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_record_photos (photo_id, record_id, photo_data, mime_type, sort_no, reg_dt)
                VALUES (?, ?, ?, 'image/jpeg', ?, ?::timestamptz)
                """,
                photoId,
                recordId,
                JPEG,
                sortNo,
                uploadedAt);
        markShown();
        return photoId;
    }

    /** 서버가 사진을 넣거나 기록을 처음 공개할 때 적는 "보이기 시작한 시각"을 같은 규칙으로 적습니다(PlaceRecordService.markPhotosShown). */
    private void markShown() {
        jdbc.update(
                """
                UPDATE restaurant_record_photos p SET shown_at = GREATEST(p.reg_dt, r.first_published_at)
                FROM restaurant_records r WHERE r.record_id = p.record_id AND r.first_published_at IS NOT NULL
                """);
        jdbc.update(
                """
                UPDATE restaurant_record_menus m SET photo_shown_at = GREATEST(m.photo_reg_dt, r.first_published_at)
                FROM restaurant_records r WHERE r.record_id = m.record_id AND r.first_published_at IS NOT NULL
                """);
    }

    private UUID menu(UUID recordId, String uploadedAt) {
        UUID menuId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO restaurant_record_menus (menu_id, record_id, menu_name, price_amt, sort_no, photo_data, photo_mime_type, photo_reg_dt)
                VALUES (?, ?, '국밥', 9000, 0, ?, 'image/jpeg', ?::timestamptz)
                """,
                menuId,
                recordId,
                JPEG,
                uploadedAt);
        markShown();
        return menuId;
    }
}
