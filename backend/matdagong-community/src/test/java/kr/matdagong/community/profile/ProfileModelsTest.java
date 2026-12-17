package kr.matdagong.community.profile;

import static kr.matdagong.community.profile.ProfileModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import kr.matdagong.common.tag.TasteTagGroup;
import org.junit.jupiter.api.Test;

/** 취향 태그로 고를 수 있는 분류와 프로필 수정 요청의 값 정리를 확인합니다. */
class ProfileModelsTest {
    @Test
    void 취향_태그는_매장_이용을_뺀_모든_분류에서_고른다() {
        assertThat(PROFILE_TAG_GROUPS).isEqualTo(EnumSet.complementOf(EnumSet.of(TasteTagGroup.VISIT)));
    }

    @Test
    void 수정_요청은_닉네임과_활동_지역의_공백을_정리하고_빈_지역과_겹친_지역을_빼고_공백뿐인_소개는_비운다() {
        UpdateProfileRequest request = new UpdateProfileRequest(
                " 국밥러 ",
                "  ",
                ActivityScope.LOCAL,
                Arrays.asList(" 서울 마포구 ", "  ", null, "서울 마포구", "부산광역시"),
                List.of(),
                List.of());

        assertThat(request.nickname()).isEqualTo("국밥러");
        assertThat(request.intro()).isNull();
        assertThat(request.activityRegions()).containsExactly("서울 마포구", "부산광역시");
    }
}
