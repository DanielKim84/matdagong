package kr.matdagong.community.profile;

import static kr.matdagong.community.profile.ProfileModels.*;

import java.io.IOException;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.media.ImageFiles;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.CommunityDatabase;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * 프로필 사진(user_profiles)을 저장·조회하고 배경 사진(user_profile_cover_photos)을 조회합니다.
 * 이미지 형식·용량 검증(validate)은 배경 사진 갤러리를 저장하는 ProfileCoverService도 함께 씁니다.
 */
@Service
public class ProfileImageService {
    /**
     * 사진 한 장 최대 크기입니다. 소셜 사진 가져오기(SocialAvatarDownloader)도 같은 한도를 씁니다. 화면은 원본을 더 크게 받아 줄인 뒤 올리고(services/photos), application.yml의
     * spring.servlet.multipart.max-file-size와 맞춥니다.
     */
    private static final int MAX_IMAGE_MEGABYTES = 5;

    static final long MAX_IMAGE_BYTES = MAX_IMAGE_MEGABYTES * 1024L * 1024;
    // 안내 문구의 숫자는 위 상수에서 만들어, 한도를 바꾸면 문구도 함께 바뀌게 합니다.
    private static final String TOO_LARGE_IMAGE = "이미지는 " + MAX_IMAGE_MEGABYTES + "MB 이하로 선택해 주세요.";

    private final JdbcTemplate jdbc;

    public ProfileImageService(@CommunityDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 사진 주소(ProfileMediaUrls)의 프로필 사진입니다. 주소의 사진 번호가 지금 사진과 같을 때만 돌려줍니다(바꾸기 전 주소는 404). 신고로 가려진 맛객이어도 돌려줍니다(가려진 맛객은 목록·프로필 응답에서 빠지므로
     * 다른 사람은 새로 주소를 받지 못하고, 본인은 자기 사진을 봄). 장소 모듈 기록 사진(PlacePhotoService)과 같은 규칙입니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Optional<ProfileImage> findAvatar(UUID accountId, UUID photoId) {
        return jdbc
                .query(
                        """
                        SELECT p.profile_img_data, p.profile_img_mime_type
                        FROM user_profiles p
                        WHERE p.account_id = ? AND p.profile_img_id = ?
                        """,
                        (rs, row) -> new ProfileImage(rs.getBytes(1), rs.getString(2)),
                        accountId,
                        photoId)
                .stream()
                .findFirst();
    }

    /** 프로필 사진이 관리자에게 가려졌는지입니다. 주소의 사진 번호가 지금 사진이 아니면 비어 있습니다(findAvatar와 같은 조건). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Optional<Boolean> isAvatarBlocked(UUID accountId, UUID photoId) {
        return jdbc
                .query(
                        "SELECT profile_img_blocked_at IS NOT NULL FROM user_profiles WHERE account_id = ? AND profile_img_id = ?",
                        (rs, row) -> rs.getBoolean(1),
                        accountId,
                        photoId)
                .stream()
                .findFirst();
    }

    /** 배경 사진이 관리자에게 가려졌는지입니다. 주소의 계정이 사진 주인이 아니면 비어 있습니다(findCoverPhoto와 같은 조건). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Optional<Boolean> isCoverPhotoBlocked(UUID accountId, UUID photoId) {
        return jdbc
                .query(
                        "SELECT blocked_at IS NOT NULL FROM user_profile_cover_photos WHERE account_id = ? AND photo_id = ?",
                        (rs, row) -> rs.getBoolean(1),
                        accountId,
                        photoId)
                .stream()
                .findFirst();
    }

    /** 주소의 계정과 사진 소유 계정이 같을 때만 반환해 다른 맛객 경로로 같은 사진을 열 수 없게 합니다. 가려진 맛객도 프로필 사진과 같이 돌려줍니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Optional<ProfileImage> findCoverPhoto(UUID accountId, UUID photoId) {
        return jdbc
                .query(
                        """
                        SELECT c.photo_data, c.mime_type FROM user_profile_cover_photos c
                        WHERE c.account_id = ? AND c.photo_id = ?
                        """,
                        (rs, row) -> new ProfileImage(rs.getBytes(1), rs.getString(2)),
                        accountId,
                        photoId)
                .stream()
                .findFirst();
    }

    /** 프로필 사진을 새 번호로 저장하고 새 사진 주소를 돌려줍니다. 화면은 이 주소를 그대로 씁니다(services/profile.ts saveMyProfile). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public String saveAvatar(UUID accountId, MultipartFile file) throws IOException {
        ProfileImage image = validate(file);
        UUID photoId = UUID.randomUUID();
        updateAvatar(accountId, photoId, image.data(), image.mimeType());
        return ProfileMediaUrls.avatar(accountId, photoId);
    }

    /**
     * 가입할 때 가져온 소셜 프로필 사진을 저장합니다. 이미 프로필 사진이 있으면 덮어쓰지 않습니다(가입을 다시 이어 하거나
     * 같은 요청이 두 번 와도 직접 고른 사진을 지키기 위해서).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void saveSocialAvatar(UUID accountId, ProfileImage image) {
        int updated = jdbc.update(
                """
                UPDATE user_profiles
                SET profile_img_id = ?, profile_img_data = ?, profile_img_mime_type = ?, profile_img_reg_dt = now(),
                    upd_dt = now()
                WHERE account_id = ? AND profile_img_data IS NULL
                """,
                UUID.randomUUID(),
                image.data(),
                image.mimeType(),
                accountId);
        if (updated == 0 && !ProfileQueries.exists(jdbc, accountId)) throw ApiErrors.profileRequired();
    }

    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void deleteAvatar(UUID accountId) {
        updateAvatar(accountId, null, null, null);
    }

    ProfileImage validate(MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > MAX_IMAGE_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, TOO_LARGE_IMAGE);
        }
        String mimeType = file.getContentType();
        byte[] data = file.getBytes();
        if (!ImageFiles.matchesSignature(mimeType, data)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "JPG, PNG, WEBP 이미지 파일을 선택해 주세요.");
        }
        return new ProfileImage(data, mimeType);
    }

    private void updateAvatar(UUID accountId, UUID photoId, byte[] data, String mimeType) {
        int updated = jdbc.update(
                """
                UPDATE user_profiles
                SET profile_img_id = ?, profile_img_data = ?, profile_img_mime_type = ?,
                    profile_img_reg_dt = CASE WHEN ?::uuid IS NULL THEN NULL ELSE now() END,
                    profile_img_blocked_at = NULL, profile_img_blocked_by = NULL,
                    profile_img_block_reason = NULL, profile_img_block_memo = NULL, upd_dt = now()
                WHERE account_id = ?
                """,
                photoId,
                data,
                mimeType,
                photoId,
                accountId);
        if (updated == 0) throw ApiErrors.profileRequired();
    }
}
