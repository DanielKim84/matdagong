package kr.matdagong.community.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.profile.ProfileImageService;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.ReportModels.ReportReason;
import kr.matdagong.community.report.ReportModels.ReportRequest;
import kr.matdagong.community.report.ReportThresholds;
import kr.matdagong.community.report.TasterReportService;
import kr.matdagong.community.setting.OperationSettingsStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * 관리자 사진 목록의 프로필·배경 사진, "여기까지 다 봤어요" 표시, 사진을 바꾸면 가림이 풀리는지, 가린 사진 되돌리기·원본 보기·불법 사진
 * 신고 수를 실제 스키마로 검증합니다.
 */
class ProfilePhotoModerationIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID TASTER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0};

    private ProfileImageService images;
    private ProfilePhotoModeration photos;
    private UUID avatarId;
    private UUID coverId;

    @BeforeEach
    void setUp() {
        truncate("admin_review_marks, admin_action_logs, user_profile_cover_photos, user_profiles");
        images = new ProfileImageService(jdbc);
        photos = new ProfilePhotoModeration(jdbc, images);
        avatarId = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO user_profiles (account_id, nickname, profile_img_id, profile_img_data, profile_img_mime_type, profile_img_reg_dt)
                VALUES (?, '맛객 민지', ?, ?, 'image/png', '2026-12-02T09:00:00Z')
                """,
                TASTER,
                avatarId,
                PNG);
        coverId = jdbc.queryForObject(
                """
                INSERT INTO user_profile_cover_photos (account_id, photo_data, mime_type, sort_no, reg_dt)
                VALUES (?, ?, 'image/png', 0, '2026-12-03T09:00:00Z') RETURNING photo_id
                """,
                UUID.class,
                TASTER,
                PNG);
    }

    @Test
    void 맛객_한_명의_사진과_가린_사진은_최근_것부터_위치_뒤로_이어_읽는다() {
        PhotoCursor latest = new PhotoCursor(Instant.parse("9999-01-01T00:00:00Z"), PhotoKind.RECORD, new UUID(-1, -1));

        var newest = photos.photosOf(TASTER, latest, 1);
        assertThat(newest).extracting(ModeratedPhoto::kind).containsExactly(PhotoKind.COVER);
        var next = photos.photosOf(TASTER, newest.getFirst().uploadedPosition(), 1);
        assertThat(next).extracting(ModeratedPhoto::kind).containsExactly(PhotoKind.AVATAR);
        assertThat(photos.photosOf(TASTER, next.getFirst().uploadedPosition(), 1))
                .isEmpty();

        photos.block(PhotoKind.AVATAR, avatarId, PhotoBlockReason.ADVERTISING, null, ADMIN);
        photos.block(PhotoKind.COVER, coverId, PhotoBlockReason.ADVERTISING, null, ADMIN);
        var lastBlocked = photos.blockedPhotosOf(TASTER, latest, 1);
        assertThat(lastBlocked).extracting(ModeratedPhoto::kind).containsExactly(PhotoKind.COVER);
        var firstBlocked = photos.blockedPhotosOf(TASTER, lastBlocked.getFirst().blockedPosition(), 1);
        assertThat(firstBlocked).extracting(ModeratedPhoto::kind).containsExactly(PhotoKind.AVATAR);
        assertThat(photos.blockedPhotosOf(TASTER, firstBlocked.getFirst().blockedPosition(), 1))
                .isEmpty();
    }

    @Test
    void 여기까지_다_봤어요를_누르면_그_뒤_사진만_새_사진이고_다른_관리자가_앞으로_되돌리지_못한다() {
        var all = photos.newPhotos(ProfilePhotoModeration.FIRST, 10);
        assertThat(all).extracting(ModeratedPhoto::kind).containsExactly(PhotoKind.AVATAR, PhotoKind.COVER);
        assertThat(all.getFirst().url()).isEqualTo("/media/profiles/%s/avatar/%s".formatted(TASTER, avatarId));

        photos.markSeen(all.getLast().uploadedPosition(), ADMIN);
        photos.markSeen(all.getFirst().uploadedPosition(), ADMIN);

        assertThat(photos.seenUntil()).isEqualTo(all.getLast().uploadedPosition());
        assertThat(photos.countNewPhotos(photos.seenUntil())).isZero();
        assertThat(ProfileQueries.nicknames(jdbc, java.util.List.of(TASTER))).containsEntry(TASTER, "맛객 민지");
    }

    @Test
    void 가린_배경_사진은_목록과_사진_주소_상태에_반영되고_프로필_사진을_바꾸면_가림이_풀린다() throws Exception {
        photos.block(PhotoKind.COVER, coverId, PhotoBlockReason.COPYRIGHT, null, ADMIN);
        photos.block(PhotoKind.AVATAR, avatarId, PhotoBlockReason.ILLEGAL, null, ADMIN);

        assertThat(images.isCoverPhotoBlocked(TASTER, coverId)).contains(true);
        assertThat(photos.blockedPhotos(
                        new PhotoCursor(Instant.parse("9999-01-01T00:00:00Z"), PhotoKind.RECORD, new UUID(-1, -1)), 10))
                .extracting(ModeratedPhoto::id)
                .containsExactlyInAnyOrder(avatarId, coverId);
        assertThat(photos.countNewPhotos(ProfilePhotoModeration.FIRST)).isZero();

        String newAvatarUrl = images.saveAvatar(TASTER, new MockMultipartFile("image", "a.png", "image/png", PNG));
        UUID newAvatarId = UUID.fromString(newAvatarUrl.substring(newAvatarUrl.lastIndexOf('/') + 1));

        assertThat(images.isAvatarBlocked(TASTER, newAvatarId)).contains(false);
        assertThat(photos.countBlockedPhotos()).isEqualTo(1);
        assertThat(photos.countNewPhotos(ProfilePhotoModeration.FIRST)).isEqualTo(1);
    }

    @Test
    void 가린_사진을_되돌리면_가린_사진에서_빠지고_가리지_않은_사진과_없는_사진은_막는다() {
        photos.block(PhotoKind.AVATAR, avatarId, PhotoBlockReason.OTHER, "다른 사람 얼굴", ADMIN);
        photos.block(PhotoKind.COVER, coverId, PhotoBlockReason.COPYRIGHT, null, ADMIN);

        photos.unblock(PhotoKind.AVATAR, avatarId, ADMIN);
        photos.unblock(PhotoKind.COVER, coverId, ADMIN);

        assertThat(photos.countBlockedPhotos()).isZero();
        assertThat(images.isAvatarBlocked(TASTER, avatarId)).contains(false);
        assertThat(images.isCoverPhotoBlocked(TASTER, coverId)).contains(false);
        // 가린 이유·메모·관리자도 함께 비워 새 사진 목록에 다시 가리지 않은 사진으로 나옵니다.
        assertThat(photos.newPhotos(ProfilePhotoModeration.FIRST, 10))
                .hasSize(2)
                .allSatisfy(photo -> assertThat(photo.block()).isNull());
        assertThat(jdbc.queryForObject(
                        """
                        SELECT count(*) FROM user_profiles
                        WHERE profile_img_blocked_by IS NOT NULL OR profile_img_block_reason IS NOT NULL
                           OR profile_img_block_memo IS NOT NULL
                        """,
                        Integer.class))
                .isZero();
        // 되돌린 일도 처리 기록에 남습니다.
        assertThat(jdbc.queryForList(
                        "SELECT target_type FROM admin_action_logs WHERE action_cd = 'PHOTO_UNBLOCK' AND admin_id = ?",
                        String.class,
                        ADMIN))
                .containsExactlyInAnyOrder("AVATAR", "COVER");

        assertStatus(() -> photos.unblock(PhotoKind.AVATAR, avatarId, ADMIN), HttpStatus.CONFLICT);
        assertStatus(() -> photos.unblock(PhotoKind.COVER, coverId, ADMIN), HttpStatus.CONFLICT);
        assertStatus(() -> photos.unblock(PhotoKind.COVER, UUID.randomUUID(), ADMIN), HttpStatus.NOT_FOUND);
        // 배경 사진 번호를 프로필 사진으로 보내면 없는 사진입니다.
        assertStatus(() -> photos.unblock(PhotoKind.AVATAR, coverId, ADMIN), HttpStatus.NOT_FOUND);
    }

    @Test
    void 관리자는_가린_사진도_원본을_받고_없는_사진이면_비어_있다() {
        photos.block(PhotoKind.AVATAR, avatarId, PhotoBlockReason.ILLEGAL, null, ADMIN);
        photos.block(PhotoKind.COVER, coverId, PhotoBlockReason.ILLEGAL, null, ADMIN);

        assertThat(photos.original(PhotoKind.AVATAR, avatarId)).hasValueSatisfying(image -> {
            assertThat(image.bytes()).isEqualTo(PNG);
            assertThat(image.mimeType()).isEqualTo("image/png");
        });
        assertThat(photos.original(PhotoKind.COVER, coverId)).hasValueSatisfying(image -> {
            assertThat(image.bytes()).isEqualTo(PNG);
            assertThat(image.mimeType()).isEqualTo("image/png");
        });
        assertThat(photos.original(PhotoKind.COVER, UUID.randomUUID())).isEmpty();
        assertThat(photos.original(PhotoKind.AVATAR, coverId)).isEmpty();
    }

    @Test
    void 배경_사진은_주소의_계정이_사진_주인일_때만_주고_가린_뒤에도_준다() {
        UUID other = UUID.fromString("22222222-2222-2222-2222-222222222222");
        profile(other, "다른 맛객");

        assertThat(images.findCoverPhoto(TASTER, coverId)).hasValueSatisfying(image -> {
            assertThat(image.data()).isEqualTo(PNG);
            assertThat(image.mimeType()).isEqualTo("image/png");
        });
        // 다른 맛객 경로로는 같은 사진을 열 수 없습니다.
        assertThat(images.findCoverPhoto(other, coverId)).isEmpty();
        assertThat(images.findCoverPhoto(TASTER, UUID.randomUUID())).isEmpty();

        // 가렸는지는 따로 묻고(isCoverPhotoBlocked), 원본은 그대로 돌려줍니다.
        photos.block(PhotoKind.COVER, coverId, PhotoBlockReason.ADVERTISING, null, ADMIN);
        assertThat(images.findCoverPhoto(TASTER, coverId)).isPresent();
    }

    @Test
    void 불법_음란_사진_신고_수는_확인_전인_그_이유의_신고만_맛객마다_센다() {
        UUID other = UUID.fromString("22222222-2222-2222-2222-222222222222");
        UUID firstReporter = UUID.fromString("40000000-0000-0000-0000-000000000001");
        UUID secondReporter = UUID.fromString("40000000-0000-0000-0000-000000000002");
        UUID thirdReporter = UUID.fromString("40000000-0000-0000-0000-000000000003");
        profile(other, "다른 맛객");
        profile(firstReporter, "신고자1");
        profile(secondReporter, "신고자2");
        profile(thirdReporter, "신고자3");
        OperationSettingsStore settings = new OperationSettingsStore(jdbc);
        TasterReportService reports = new TasterReportService(
                jdbc, new ReportThresholds(jdbc, new NotificationService(jdbc, settings), settings));
        reports.report(firstReporter, TASTER, new ReportRequest(ReportReason.ILLEGAL_PHOTO, "음란 사진이에요.", null));
        reports.report(secondReporter, TASTER, new ReportRequest(ReportReason.ILLEGAL_PHOTO, "불법 사진이에요.", null));
        reports.report(thirdReporter, TASTER, new ReportRequest(ReportReason.SPAM, "가게 홍보만 해요.", null));
        reports.report(firstReporter, other, new ReportRequest(ReportReason.SPAM, "가게 홍보만 해요.", null));

        // 다른 이유의 신고는 세지 않고, 그 이유의 신고가 없는 맛객은 담지 않습니다.
        assertThat(photos.illegalPhotoReports(List.of(TASTER, other, UUID.randomUUID())))
                .containsOnly(Map.entry(TASTER, 2));
        assertThat(photos.illegalPhotoReports(List.of(other))).isEmpty();
        assertThat(photos.illegalPhotoReports(List.of())).isEmpty();

        // 관리자가 확인한 신고는 빠집니다.
        jdbc.update(
                """
                UPDATE taster_reports SET status = 'DISMISSED', handled_at = now(), handled_by = ?
                WHERE target_account_id = ? AND reporter_account_id = ?
                """,
                ADMIN,
                TASTER,
                firstReporter);
        assertThat(photos.illegalPhotoReports(List.of(TASTER))).containsOnly(Map.entry(TASTER, 1));
    }

    private static void profile(UUID accountId, String nickname) {
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)",
                accountId,
                nickname);
    }

    private static void assertStatus(Runnable action, HttpStatus status) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                        exception.getStatusCode())
                .isEqualTo(status));
    }
}
