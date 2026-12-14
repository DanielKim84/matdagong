package kr.matdagong.common.tag;

/**
 * 취향 태그의 분류입니다. DB의 tag_group 값과 API JSON 값이 이 이름 그대로입니다.
 * 커뮤니티의 태그 사전과 장소 모듈의 기록 태그가 같은 분류 이름을 씁니다.
 * 화면 이름(label)과 고를 수 있는 수(maxSelections)는 화면의 models/tasteTags.ts와 같게 맞춥니다.
 * 한도: 음식 종류·맛처럼 뚜렷한 분류는 5개, 한 가게에 여러 개가 함께 맞기 쉬운 분위기 분류(여행·뷰·"누구와 · 언제")는 10개입니다.
 * 매장 이용(VISIT) 10개는 프로필의 피하고 싶은 조건 한도입니다(불편한 것은 원하는 만큼, 커뮤니티 ProfileModels.MAX_EXCLUDED_TAGS). 기록 한 건의 매장 이용은 따로 5개입니다
 * (장소 모듈 PlaceRecordModels, 화면 recordModel.ts MAX_VISIT_CONDITIONS).
 */
public enum TasteTagGroup {
    /** 식당 기록에 보임(화면 기록하기는 가게 분류로 식당·카페를 정함) */
    CUISINE("음식 종류", 5),
    /** 식당 기록에 보임(화면 기록하기는 가게 분류로 식당·카페를 정함) */
    TASTE("맛·특징", 5),
    /** 카페·디저트 가게 기록에 보임(카페 종류와 빵·디저트를 한 분류로 둠) */
    CAFE("카페·디저트", 5),
    /** 모든 가게 기록에 보임 */
    TRAVEL("여행·나들이", 10),
    /** 모든 가게 기록에 보임 */
    MOOD("뷰·분위기", 10),
    /** 모든 가게 기록에 보임 */
    OCCASION("누구와 · 언제", 10),
    /** 주차·웨이팅처럼 메뉴가 아닌 매장 이용 조건입니다. 기록의 매장 이용 조건과 피하고 싶은 조건에만 씁니다. */
    VISIT("매장 이용", 10);

    private final String label;
    private final int maxSelections;

    TasteTagGroup(String label, int maxSelections) {
        this.label = label;
        this.maxSelections = maxSelections;
    }

    /** 오류 문구에 쓰는 화면 이름입니다. */
    public String label() {
        return label;
    }

    /** 취향 태그(프로필)·기록에서 이 분류의 태그를 최대 몇 개까지 고를 수 있는지입니다. */
    public int maxSelections() {
        return maxSelections;
    }

    /** 문자열 분류 값을 enum으로 바꿉니다. 목록에 없는 값이면 null입니다. */
    public static TasteTagGroup fromName(String name) {
        if (name == null) return null;
        for (TasteTagGroup group : values()) {
            if (group.name().equals(name)) return group;
        }
        return null;
    }
}
