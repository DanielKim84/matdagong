package kr.matdagong.community.taster;

import java.util.List;
import kr.matdagong.community.profile.ProfileModels.ActivityScope;

/** 맛객 목록 API의 응답 자료형입니다. */
public final class TasterModels {
    private TasterModels() {}

    /**
     * 다른 맛객 한 명의 공개 프로필과 나와의 취향·신뢰 비교 결과입니다. 맛객의 분야(식당·카페)는 담지 않고 화면이 공개 기록의
     * 가게 분류로 정합니다(frontend tasters/tasterData tasterKindOf).
     *
     * @param matchScore 나와의 취향 일치율(0~100). 계산 방법은 TasteMatch에 있고, 내가 고른 취향 태그가 없어 비교할 수 없으면 null입니다
     *     (겹치는 태그가 없는 0%와 구분). 화면은 0과 null 모두 취향 %를 숨깁니다(TasteScore).
     * @param trustScore 같은 맛집 경험으로 쌓인 신뢰 %(0~100). 함께 다녀온 맛집이 없으면 null이고 화면은 취향 %를 보여 줍니다.
     * @param trustLevel 신뢰 등급. trustScore가 null이면 null입니다.
     */
    public record TasterView(
            String tasterId,
            String tasterName,
            String avatar,
            int avatarVariant,
            List<String> profileCoverUrls,
            ActivityScope activityScope,
            List<String> activityRegions,
            String intro,
            int subscriberCount,
            List<String> profileTags,
            Integer matchScore,
            Integer trustScore,
            TrustLevel trustLevel) {}

    /**
     * 신뢰 %에 붙는 등급입니다. 등급을 잘게 나누지 않고 '믿고 가는 맛객' 하나만 둡니다.
     * 함께 다녀온 맛집이 5곳(TasteTrust.MIN_SHARED_PLACES) 미만이면 퍼센트와 상관없이 LEARNING입니다.
     */
    public enum TrustLevel {
        /** 아직 알아 가는 중 */
        LEARNING,
        /** 10~79%: 따로 표시하지 않음 */
        NORMAL,
        /** 80% 이상: 믿고 가는 맛객 */
        TRUSTED,
        /** 10% 미만: 입맛이 다른 편 */
        DIFFERENT
    }
}
