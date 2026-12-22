package kr.matdagong.community.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.UUID;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.community.profile.ProfileImageService;
import kr.matdagong.community.profile.ProfileQueries;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

/** 관리자 사진 목록의 프로필·배경 사진, "여기까지 다 봤어요" 표시, 사진을 바꾸면 가림이 풀리는지를 실제 스키마로 검증합니다. */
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
}
