package kr.matdagong.community.profile;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.common.text.Texts;

/** 내 프로필 API의 요청·응답 자료형과 프로필 설정 값 목록입니다. */
public final class ProfileModels {

    /**
     * 닉네임 최대 글자 수입니다. 화면 models/community.ts의 MAX_NICKNAME_LENGTH와 맞춥니다. 처음 만들 때 겹쳐서 붙이는
     * 접미사도 이 안에 들어가게 자르고(NicknameCandidates), 미리 확인(isNicknameAvailable)도 이 한도를 넘으면 쓸 수 없다고
     * 답합니다. DB 칼럼(VARCHAR(30))은 저장 상한일 뿐입니다.
     */
    static final int MAX_NICKNAME_LENGTH = 12;

    private static final String NICKNAME_REQUIRED = "맛객 닉네임을 입력해 주세요.";
    private static final String NICKNAME_TOO_LONG = "닉네임은 " + MAX_NICKNAME_LENGTH + "자 이하로 입력해 주세요.";
    /** VISIT을 뺀 분류별 한도의 합(5+5+5+10+10+10)입니다. 애너테이션 값이라 상수로 둡니다. */
    static final int MAX_NON_VISIT_TAGS = 45;
    /** 피하고 싶은 조건 최대 개수입니다. TasteTagGroup.VISIT.maxSelections와 같고, 애너테이션 값이라 상수로 둡니다. */
    static final int MAX_EXCLUDED_TAGS = 10;

    private ProfileModels() {}

    /**
     * 취향 태그(프로필)로 고를 수 있는 분류입니다. 매장 이용(VISIT)만 빼고 모두 고르며, VISIT은 피하고 싶은 조건에만 씁니다.
     * 맛객이 스스로 고르던 분야(식당·카페)는 없앴으므로(2026-12-11, 커뮤니티 V55) 분야마다 다르게 거르지 않습니다.
     * 화면 models/tasteTags.ts의 PROFILE_TASTE_GROUPS와 같습니다.
     */
    public static final Set<TasteTagGroup> PROFILE_TAG_GROUPS =
            Collections.unmodifiableSet(EnumSet.complementOf(EnumSet.of(TasteTagGroup.VISIT)));

    /** 주 활동 방식입니다. TRAVEL(여행 위주)이면 활동 지역을 저장하지 않습니다. */
    public enum ActivityScope {
        LOCAL,
        TRAVEL,
        BOTH
    }

    /** 닉네임 미리 확인 응답입니다. 화면 services/profile.ts checkNicknameAvailable과 맞춥니다. */
    public record NicknameAvailability(boolean available) {}

    public record EnsureProfileRequest(
            @NotBlank(message = NICKNAME_REQUIRED) @Size(max = MAX_NICKNAME_LENGTH, message = NICKNAME_TOO_LONG)
                    String nickname) {}

    /**
     * 활동 지역은 최대 3곳입니다(프로필 편집 보드 15-01). DB 제약 ck_user_profiles_activity_regions(V45)와 화면의
     * MAX_ACTIVITY_REGIONS(frontend models/community.ts)와 같은 값입니다.
     */
    public static final int MAX_ACTIVITY_REGIONS = 3;

    /** 활동 지역 목록의 앞뒤 공백을 지우고, 빈 칸과 같은 지역을 빼고 고른 순서를 지킵니다. 없으면 빈 목록입니다. */
    static List<String> cleanRegions(List<String> regions) {
        if (regions == null) return List.of();
        return regions.stream()
                .map(Texts::blankToNull)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
    }

    /**
     * 프로필 수정 요청입니다. 화면은 활동 방식을 늘 보냅니다. 취향 태그(profileTags)는 맛객 프로필에 보이고 맛객 취향 %에도
     * 쓰이며, 피하고 싶은 조건(excludedTags)만 나만 보는 설정입니다. 닉네임·소개·활동 지역의 앞뒤 공백은 검증 전에
     * 지웁니다(소개·활동 지역이 공백뿐이면 비움). 소개 300자는 화면 useProfileForm의 MAX_INTRO_LENGTH와 맞춥니다. 태그 목록
     * 길이는 형식만 막고, 분류별 한도(TasteTagGroup.maxSelections)와 사전에 있는 태그인지·취향 태그가 PROFILE_TAG_GROUPS인지·
     * 피할 수 있는 조건(visit_role AVOID·BOTH)인지는 UserProfileService가 확인합니다.
     */
    public record UpdateProfileRequest(
            @NotBlank(message = NICKNAME_REQUIRED) @Size(max = MAX_NICKNAME_LENGTH, message = NICKNAME_TOO_LONG)
                    String nickname,
            @Size(max = 300, message = "소개는 300자 이하로 입력해 주세요.") String intro,
            @NotNull(message = "활동 방식을 선택해 주세요.") ActivityScope activityScope,
            @Size(max = MAX_ACTIVITY_REGIONS, message = "활동 지역은 최대 3곳까지 고를 수 있어요.")
                    List<@Size(max = 50, message = "활동 지역은 50자 이하로 입력해 주세요.") String> activityRegions,
            @Size(max = MAX_NON_VISIT_TAGS) List<@NotBlank @Size(max = 30) String> profileTags,
            @Size(max = MAX_EXCLUDED_TAGS, message = "피하고 싶은 조건은 최대 " + MAX_EXCLUDED_TAGS + "개까지 선택할 수 있어요.")
                    List<@NotBlank @Size(max = 30) String> excludedTags) {
        public UpdateProfileRequest {
            nickname = nickname == null ? null : nickname.trim();
            intro = Texts.blankToNull(intro);
            // 법정동 목록에 있는 이름인지는 서버가 보지 않습니다. 화면이 목록(public/data/kr-legal-dong.json)으로만 고르게 하고,
            // 잘못 넣어도 자기 프로필 표시만 바뀌므로 목록을 서버에 하나 더 두지 않습니다(2026-12-11 사용자 결정).
            activityRegions = cleanRegions(activityRegions);
        }
    }

    /**
     * 내 프로필 응답입니다.
     *
     * @param hiddenByReports 신고가 쌓여 자동으로 가려졌으면 true. 화면은 안내를 띄우고, 장소 모듈은 새 기록을 막습니다(AuthorProfiles).
     */
    public record ProfileView(
            UUID accountId,
            String nickname,
            String profileImgUrl,
            int avatarVariant,
            List<String> profileCoverUrls,
            ActivityScope activityScope,
            List<String> activityRegions,
            String intro,
            List<String> profileTags,
            List<String> excludedTags,
            boolean hiddenByReports) {}

    /**
     * 소셜 프로필 사진 가져오기 요청입니다. 주소는 공통 로그인 가입 상태의 profileImageUrl(dagong-auth, 1000자까지)이고,
     * 화면 services/profile.ts importSocialAvatar와 맞춥니다.
     */
    public record SocialAvatarRequest(@NotBlank @Size(max = 1000) String imageUrl) {}

    /** 검증을 마친 이미지 파일 데이터와 MIME 형식입니다. */
    public record ProfileImage(byte[] data, String mimeType) {}

    /** 프로필 사진을 바꾼 뒤의 새 사진 주소입니다(ProfileMediaUrls.avatar). */
    public record AvatarView(String profileImgUrl) {}
}
