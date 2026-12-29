package kr.matdagong.place.catalog;

import kr.matdagong.common.rules.AppRules;

/**
 * "카페·디저트 가게인지"를 SQL로 가리는 한 곳입니다. 가게 분류(restaurant_places.category)에 카페 낱말(shared/app-rules.json
 * place.cafeCategoryWords, 화면 models/place isCafeCategory와 같은 목록) 중 하나라도 들어 있으면 카페입니다. 발견의 분야 칩
 * (PlaceDiscoverService)과 맛객 분야를 정하는 카페 기록 수(profile/TasterRecordCounts)가 같은 조각을 씁니다.
 */
public final class CafeCategory {
    private CafeCategory() {}

    /** {@link #IS_CAFE}의 ? 자리에 넣는 카페 낱말 배열입니다(JDBC에는 (Object)로 넘김). */
    public static final String[] WORDS = AppRules.PLACE_CAFE_CATEGORY_WORDS.toArray(String[]::new);

    /** 장소 별칭 p의 분류에 카페 낱말이 있는지입니다. ? 하나에 {@link #WORDS}를 넣습니다. */
    public static final String IS_CAFE =
            "EXISTS (SELECT 1 FROM unnest(?::text[]) word WHERE strpos(p.category, word) > 0)";
}
