package kr.matdagong.api.admin;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import kr.matdagong.common.moderation.ListCursor;

/**
 * 다공 관리자 목록(맛객 신고·이의 신청·태그 요청·가게 제보·사용자 관리) 한 묶음입니다. lastPosition은 다음 묶음 요청(cursor)에 그대로 씁니다.
 * counts는 위쪽 칩마다의 전체 수(칩 이름 → 수, 예: OPEN·DONE, PENDING·APPROVED·REJECTED)이고, 처리한 칩의 수는 찾는 글자(q)가
 * 있으면 그에 맞는 수입니다. pageSize는 한 번에 불러오는 줄 수로, 화면이 "20건씩 불러와요" 안내에 씁니다(숫자를 화면에 따로 적지
 * 않음). 화면은 dagong-admin listParts.tsx usePagedList가 읽습니다.
 */
public record AdminPage<T>(
        List<T> items, String lastPosition, boolean hasMore, Map<String, Integer> counts, int pageSize) {
    /** 한 번에 불러오는 줄 수입니다(관리자 시안 "20건씩 불러와요"). */
    public static final int PAGE_SIZE = 20;

    /** rows는 PAGE_SIZE+1줄까지 읽은 것이라, 한 줄이 더 있으면 다음 묶음이 있다는 뜻입니다. */
    static <T> AdminPage<T> of(List<T> rows, Function<T, ListCursor> position, Map<String, Integer> counts) {
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<T> items = rows.subList(0, Math.min(PAGE_SIZE, rows.size()));
        String last = items.isEmpty() ? null : position.apply(items.getLast()).encode();
        return new AdminPage<>(List.copyOf(items), last, hasMore, Map.copyOf(counts), PAGE_SIZE);
    }
}
