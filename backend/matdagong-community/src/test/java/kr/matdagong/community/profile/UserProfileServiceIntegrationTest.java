package kr.matdagong.community.profile;

import static kr.matdagong.community.profile.ProfileModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.tastetag.TagGroupLimits;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequest;
import kr.matdagong.community.tastetag.TasteTagModels.TagRequestType;
import kr.matdagong.community.tastetag.TasteTagRequestService;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** 프로필 생성·수정과 태그 규칙, 프로필이 없을 때의 오류 응답을 실제 스키마로 확인합니다. */
class UserProfileServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID FIRST = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID SECOND = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID THIRD = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final String INSERT_PROFILE =
            "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, ?, 1)";
    private static final byte[] PNG = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00};

    private UserProfileService profiles;
    private ProfileImageService images;
    private ProfileCoverService covers;

    @BeforeEach
    void setUp() {
        truncate("user_profiles");
        images = new ProfileImageService(jdbc);
        covers = new ProfileCoverService(jdbc, images);
        profiles = new UserProfileService(jdbc, new TagGroupLimits(jdbc));
    }

    @Test
    void 프로필을_만들면_소개는_비워_두고_다른_계정과_겹친_닉네임에는_계정_ID를_붙인다() {
        ProfileView first = profiles.ensureProfile(FIRST, " 국밥러 ");
        ProfileView second = profiles.ensureProfile(SECOND, "국밥러");

        assertThat(first.nickname()).isEqualTo("국밥러");
        assertThat(first.intro()).isNull();
        assertThat(first.activityScope()).isEqualTo(ActivityScope.LOCAL);
        assertThat(second.nickname()).isEqualTo("국밥러-222222");
        // 이미 있는 프로필은 다시 만들 때 닉네임을 덮어쓰지 않습니다.
        assertThat(profiles.ensureProfile(FIRST, "새이름").nickname()).isEqualTo("국밥러");
        assertThat(profiles.findProfile(UUID.randomUUID())).isEmpty();
    }

    @Test
    void 자동_닉네임은_계정_ID_접미사까지_겹치면_무작위_접미사로_만든다() {
        profiles.ensureProfile(FIRST, "국밥러");
        insertProfile(THIRD, "국밥러-222222");

        String nickname = profiles.ensureProfile(SECOND, "국밥러").nickname();

        assertThat(nickname).matches("국밥러-[0-9a-f]{6}").isNotEqualTo("국밥러-222222");
    }

    @Test
    void 자동_닉네임을_정하는_사이에_같은_닉네임이_먼저_저장되면_다음_후보로_만든다() throws Exception {
        ProfileView created = callBlockedByUncommitted(
                other -> other.update(INSERT_PROFILE, THIRD, "국밥러"), () -> profiles.ensureProfile(SECOND, "국밥러"));

        assertThat(created.nickname()).isEqualTo("국밥러-222222");
    }

    @Test
    void 닉네임_미리_확인은_다른_맛객이_쓰는_이름과_빈_이름_한도를_넘는_이름만_막고_내_이름은_통과시킨다() {
        profiles.ensureProfile(FIRST, "국밥러");

        assertThat(profiles.isNicknameAvailable(" 국밥러 ", SECOND)).isFalse();
        assertThat(profiles.isNicknameAvailable("국밥러", FIRST)).isTrue();
        assertThat(profiles.isNicknameAvailable("냉면러", SECOND)).isTrue();
        assertThat(profiles.isNicknameAvailable("  ", SECOND)).isFalse();
        assertThat(profiles.isNicknameAvailable("가".repeat(ProfileModels.MAX_NICKNAME_LENGTH + 1), SECOND))
                .isFalse();
    }

    @Test
    void 닉네임을_바꾸는_사이에_다른_계정이_같은_닉네임을_먼저_저장하면_409로_안내한다() {
        profiles.ensureProfile(SECOND, "냉면러");

        assertStatus(
                () -> callBlockedByUncommitted(
                        other -> other.update(INSERT_PROFILE, THIRD, "국밥러"),
                        () -> profiles.updateProfile(SECOND, request("국밥러", List.of(), List.of()))),
                HttpStatus.CONFLICT,
                UserProfileService.NICKNAME_TAKEN);
        assertThat(profiles.findProfile(SECOND).orElseThrow().nickname()).isEqualTo("냉면러");
    }

    @Test
    void 취향_태그는_매장_이용을_뺀_모든_분류를_받고_제외는_방문_조건만_받는다() {
        profiles.ensureProfile(FIRST, "국밥러");
        String cuisine = tagName(TasteTagGroup.CUISINE);
        String cafe = tagName(TasteTagGroup.CAFE);
        String visit = avoidableVisitTag();

        // 분야 고르기를 없애 식당(음식 종류)과 카페 태그를 함께 고를 수 있습니다.
        ProfileView updated = profiles.updateProfile(FIRST, request("국밥러", List.of(cuisine, cafe), List.of(visit)));

        assertThat(updated.profileTags()).containsExactlyInAnyOrder(cuisine, cafe);
        assertThat(updated.excludedTags()).containsExactly(visit);
        assertStatus(
                () -> profiles.updateProfile(FIRST, request("국밥러", List.of(visit), List.of())),
                HttpStatus.BAD_REQUEST,
                "목록에 있는 취향 태그만 선택해 주세요.");
        assertStatus(
                () -> profiles.updateProfile(FIRST, request("국밥러", List.of(), List.of(cuisine))),
                HttpStatus.BAD_REQUEST,
                "목록에 있는 취향 태그만 선택해 주세요.");
        // 찾아가는 이유인 매장 이용 태그(visit_role SEEK, 예: 주차 편리)는 피하고 싶은 조건으로 고를 수 없습니다.
        String seek = jdbc.queryForObject(
                "SELECT tag_name FROM taste_tags WHERE visit_role = 'SEEK' ORDER BY sort_order LIMIT 1", String.class);
        assertStatus(
                () -> profiles.updateProfile(FIRST, request("국밥러", List.of(), List.of(seek))),
                HttpStatus.BAD_REQUEST,
                "피할 수 있는 매장 이용 조건만 골라 주세요.");
    }

    @Test
    void 분류마다_정한_수까지만_고를_수_있다() {
        profiles.ensureProfile(FIRST, "국밥러");
        List<String> fiveCuisines = tagNames(TasteTagGroup.CUISINE, 5);
        List<String> sixTastes = tagNames(TasteTagGroup.TASTE, 6);
        List<String> cafeAndTravel = List.of(tagName(TasteTagGroup.CAFE), tagName(TasteTagGroup.TRAVEL));

        ProfileView restaurant = profiles.updateProfile(FIRST, request("국밥러", fiveCuisines, List.of()));
        ProfileView cafe = profiles.updateProfile(FIRST, request("국밥러", cafeAndTravel, List.of()));

        assertThat(restaurant.profileTags()).hasSize(5);
        assertThat(cafe.profileTags()).containsExactlyElementsOf(cafeAndTravel);
        assertStatus(
                () -> profiles.updateProfile(FIRST, request("국밥러", sixTastes, List.of())),
                HttpStatus.BAD_REQUEST,
                "'맛·특징'에서는 최대 5개까지 선택할 수 있어요.");
    }

    @Test
    void 여행_위주_맛객은_활동_지역을_저장하지_않는다() {
        profiles.ensureProfile(FIRST, "국밥러");

        ProfileView local = profiles.updateProfile(FIRST, request("국밥러", List.of(), List.of()));
        ProfileView travel = profiles.updateProfile(
                FIRST,
                new UpdateProfileRequest("국밥러", null, ActivityScope.TRAVEL, List.of("마포"), List.of(), List.of()));

        assertThat(local.activityRegions()).containsExactly("마포", "서울특별시");
        assertThat(travel.activityRegions()).isEmpty();
        assertThat(travel.activityScope()).isEqualTo(ActivityScope.TRAVEL);
    }

    @Test
    void 다른_맛객이_쓰는_닉네임으로는_바꿀_수_없다() {
        profiles.ensureProfile(FIRST, "국밥러");
        profiles.ensureProfile(SECOND, "냉면러");

        assertStatus(
                () -> profiles.updateProfile(SECOND, request("국밥러", List.of(), List.of())),
                HttpStatus.CONFLICT,
                UserProfileService.NICKNAME_TAKEN);
    }

    @Test
    void 프로필_사진을_바꾸면_새_번호의_주소가_되고_옛_주소는_열리지_않는다() throws Exception {
        insertProfile(FIRST, "국밥러");
        String firstUrl = images.saveAvatar(FIRST, new MockMultipartFile("file", "a.png", "image/png", PNG));
        UUID firstPhotoId = avatarPhotoId(FIRST);
        String secondUrl = images.saveAvatar(FIRST, new MockMultipartFile("file", "b.png", "image/png", PNG));

        assertThat(firstUrl).isEqualTo("/media/profiles/" + FIRST + "/avatar/" + firstPhotoId);
        assertThat(secondUrl).isEqualTo("/media/profiles/" + FIRST + "/avatar/" + avatarPhotoId(FIRST));
        assertThat(secondUrl).isNotEqualTo(firstUrl);
        assertThat(images.findAvatar(FIRST, firstPhotoId)).isEmpty();
        assertThat(images.findAvatar(FIRST, avatarPhotoId(FIRST))).isPresent();

        images.deleteAvatar(FIRST);
        assertThat(avatarPhotoId(FIRST)).isNull();
    }

    @Test
    void 소셜_프로필_사진은_프로필_사진이_없을_때만_채운다() {
        insertProfile(FIRST, "국밥러");
        images.saveSocialAvatar(FIRST, new ProfileImage(PNG, "image/png"));
        UUID savedPhotoId = avatarPhotoId(FIRST);
        assertThat(images.findAvatar(FIRST, savedPhotoId))
                .hasValueSatisfying(saved -> assertThat(saved.data()).isEqualTo(PNG));

        // 직접 고른 사진이 있으면 가입을 다시 이어 해도 소셜 사진으로 덮어쓰지 않습니다.
        byte[] otherPng = PNG.clone();
        otherPng[otherPng.length - 1] = 1;
        images.saveSocialAvatar(FIRST, new ProfileImage(otherPng, "image/png"));
        assertThat(avatarPhotoId(FIRST)).isEqualTo(savedPhotoId);
        assertThat(images.findAvatar(FIRST, savedPhotoId))
                .hasValueSatisfying(saved -> assertThat(saved.data()).isEqualTo(PNG));
    }

    @Test
    void 프로필이_없으면_수정_이미지_태그_제안을_같은_409_문구로_안내한다() {
        MockMultipartFile image = new MockMultipartFile("file", "a.png", "image/png", PNG);
        TasteTagRequestService tagRequests = new TasteTagRequestService(jdbc);

        assertStatus(
                () -> profiles.updateProfile(FIRST, request("국밥러", List.of(), List.of())),
                HttpStatus.CONFLICT,
                ApiErrors.PROFILE_REQUIRED);
        assertStatus(() -> images.saveAvatar(FIRST, image), HttpStatus.CONFLICT, ApiErrors.PROFILE_REQUIRED);
        assertStatus(
                () -> images.saveSocialAvatar(FIRST, new ProfileImage(PNG, "image/png")),
                HttpStatus.CONFLICT,
                ApiErrors.PROFILE_REQUIRED);
        assertStatus(() -> covers.addCovers(FIRST, List.of(image)), HttpStatus.CONFLICT, ApiErrors.PROFILE_REQUIRED);
        assertStatus(
                () -> tagRequests.create(FIRST, new TagRequest(TagRequestType.TAG, "새 태그", TasteTagGroup.TASTE, null)),
                HttpStatus.CONFLICT,
                ApiErrors.PROFILE_REQUIRED);
    }

    @Test
    void 배경_사진은_순서대로_쌓이고_지우면_순번을_다시_매긴다() throws Exception {
        profiles.ensureProfile(FIRST, "국밥러");
        MockMultipartFile image = new MockMultipartFile("files", "a.png", "image/png", PNG);
        MockMultipartFile notImage = new MockMultipartFile("files", "a.png", "image/png", new byte[] {1, 2, 3});

        List<String> urls = covers.addCovers(FIRST, List.of(image, image, image));
        UUID firstPhoto = photoId(urls.get(0));
        covers.removeCover(FIRST, firstPhoto);
        covers.removeCover(FIRST, firstPhoto);

        assertThat(urls).hasSize(3);
        assertThat(profiles.findProfile(FIRST).orElseThrow().profileCoverUrls())
                .containsExactlyElementsOf(urls.subList(1, 3));
        assertThat(jdbc.queryForList(
                        "SELECT sort_no FROM user_profile_cover_photos WHERE account_id = ? ORDER BY sort_no",
                        Integer.class,
                        FIRST))
                .containsExactly(0, 1);

        // 가운데 사진을 지워도 남은 사진의 앞뒤 순서는 그대로입니다.
        List<String> added = covers.addCovers(FIRST, List.of(image));
        covers.removeCover(FIRST, photoId(added.get(1)));
        assertThat(profiles.findProfile(FIRST).orElseThrow().profileCoverUrls())
                .containsExactly(added.get(0), added.get(2));
        assertStatus(
                () -> covers.addCovers(FIRST, List.of(notImage)),
                HttpStatus.BAD_REQUEST,
                "JPG, PNG, WEBP 이미지 파일을 선택해 주세요.");
    }

    private static UUID avatarPhotoId(UUID accountId) {
        return jdbc.queryForObject(
                "SELECT profile_img_id FROM user_profiles WHERE account_id = ?", UUID.class, accountId);
    }

    private static UUID photoId(String coverUrl) {
        return UUID.fromString(coverUrl.substring(coverUrl.lastIndexOf('/') + 1));
    }

    private static void insertProfile(UUID accountId, String nickname) {
        jdbc.update(INSERT_PROFILE, accountId, nickname);
    }

    /** 피하고 싶은 조건으로 고를 수 있는(visit_role AVOID·BOTH) 매장 이용 태그 하나입니다. */
    private static String avoidableVisitTag() {
        return jdbc.queryForObject(
                "SELECT tag_name FROM taste_tags WHERE visit_role IN ('AVOID', 'BOTH') ORDER BY sort_order LIMIT 1",
                String.class);
    }

    private static String tagName(TasteTagGroup group) {
        return tagNames(group, 1).get(0);
    }

    private static List<String> tagNames(TasteTagGroup group, int count) {
        return jdbc.queryForList(
                "SELECT tag_name FROM taste_tags WHERE tag_group = ? ORDER BY sort_order LIMIT ?",
                String.class,
                group.name(),
                count);
    }

    private static UpdateProfileRequest request(String nickname, List<String> profileTags, List<String> excluded) {
        return new UpdateProfileRequest(
                nickname, null, ActivityScope.LOCAL, List.of("마포", "서울특별시"), profileTags, excluded);
    }

    static void assertStatus(ThrowingCallable call, HttpStatus status, String detail) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
            assertThat(exception.getStatusCode()).isEqualTo(status);
            assertThat(exception.getReason()).isEqualTo(detail);
        });
    }
}
