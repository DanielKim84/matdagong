package kr.matdagong.common.jdbc;

import java.util.Arrays;

/**
 * 사용자 검색어를 LIKE·ILIKE 패턴에 넣을 때 쓰는 도우미입니다. 검색어의 %, _ 가 와일드카드로 동작하지 않도록 \ 로
 * 이스케이프하므로, SQL에는 반드시 {@code ILIKE ? ESCAPE '\'}처럼 ESCAPE 절을 함께 씁니다.
 */
public final class LikePatterns {
    private LikePatterns() {}

    /** 검색어를 그대로 포함하는 값을 찾는 패턴("%검색어%")을 만듭니다. */
    public static String contains(String keyword) {
        return "%" + escape(keyword) + "%";
    }

    /**
     * 검색어를 띄어쓰기로 나눈 단어마다 contains 패턴을 만듭니다("서울 국밥" → "%서울%", "%국밥%"). 검색어가 비면 빈 배열입니다.
     * SQL은 모든 단어가 맞아야 하는 조건으로 씁니다(화면의 utils/search.ts matchesAllWords와 같은 규칙).
     */
    public static String[] containsEachWord(String query) {
        if (query == null || query.isBlank()) return new String[0];
        return Arrays.stream(query.trim().split("\\s+"))
                .distinct()
                .map(LikePatterns::contains)
                .toArray(String[]::new);
    }

    /** 이스케이프 문자(\)를 먼저 바꿔야 뒤에서 붙인 \ 가 다시 바뀌지 않습니다. */
    static String escape(String keyword) {
        return keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
