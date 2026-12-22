package kr.matdagong.common.jdbc;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 조건에 따라 이어 붙이는 SQL 글과 자리표시자 값을 쓰는 순서대로 함께 모읍니다. 맛객 목록(커뮤니티 TasterQuery)과 발견 목록·지도 핀
 * (장소 PlaceDiscoverService)처럼 거르기·정렬이 요청마다 달라지는 조회가 씁니다. 글에는 코드에 고정된 조각만 넣고, 사용자 값은 늘
 * values로 넘겨 ?에 바인딩합니다.
 */
public final class Sql {
    private final StringBuilder text = new StringBuilder();
    private final List<Object> args = new ArrayList<>();

    public Sql add(String part, Object... values) {
        text.append(part);
        Collections.addAll(args, values);
        return this;
    }

    /** 다른 조각(같은 규칙으로 만든 Sql)을 글과 값 그대로 뒤에 붙입니다. */
    public Sql add(Sql part) {
        text.append(part.text);
        args.addAll(part.args);
        return this;
    }

    public String text() {
        return text.toString();
    }

    public Object[] args() {
        return args.toArray();
    }
}
