package kr.matdagong.community.tastetag;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 태그 이름을 다루는 규칙 한 곳입니다. 앱 태그 제안(TagRequest·TasteTagRequestService)과 관리자 태그 사전(TasteTagDictionary)이
 * 같은 정리 방식과 같은 "이미 있는 이름" 기준을 쓰도록 모았습니다. 트랜잭션은 부르는 Service가 엽니다.
 */
public final class TasteTagNames {
    private TasteTagNames() {}

    /** 앞뒤 공백을 지우고 연속 공백을 한 칸으로 줄입니다. null은 null입니다. */
    public static String clean(String name) {
        return name == null ? null : name.strip().replaceAll("\\s+", " ");
    }

    /** 태그 사전에 같은 이름(대소문자 무시)이 있는지입니다. 숨긴 태그도 있는 이름으로 봅니다. */
    public static boolean exists(JdbcTemplate jdbc, String name) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM taste_tags WHERE lower(tag_name) = lower(?))", Boolean.class, name));
    }
}
