package kr.matdagong.common.moderation;

import java.util.List;
import java.util.function.Function;

/**
 * 앱 목록을 서버가 정해진 수만큼씩 나눠 주는 한 묶음입니다(알림함 NotificationService.list, 나를 구독한 사람
 * SubscriptionService.subscribers). 화면은 nextCursor를 다음 요청의 cursor로 그대로 보내고, null이면 끝입니다. 관리자 화면도
 * 칩별 수가 필요 없는 묶음(맛객 신고 "이 맛객의 사진", 사용자 관리 처리 내역)은 이 모양을 쓰고, 칩별 수와 pageSize를 함께 주는 목록은 api
 * 모듈 AdminPage를 씁니다.
 *
 * @param nextCursor 마지막 줄의 위치(보통 ListCursor.encode). 다음 묶음이 없으면 null입니다.
 */
public record ListSlice<T>(List<T> items, String nextCursor) {
    /**
     * 앱 목록 한 묶음의 줄 수입니다. 화면이 받아 둔 목록을 나눠 그리는 수(frontend hooks/useListPage LIST_PAGE_SIZE, 2026-12-14
     * 사용자 결정 "목록형은 20")와 같게 둡니다. 한쪽을 바꾸면 다른 쪽도 바꿉니다.
     */
    public static final int APP_PAGE_SIZE = 20;

    /**
     * pageSize+1줄까지 읽은 rows를 한 묶음으로 자릅니다. 한 줄이 더 있으면 다음 묶음이 있다는 뜻이라 보여 줄 마지막 줄의 위치를
     * nextCursor로 둡니다.
     */
    public static <T> ListSlice<T> of(List<T> rows, int pageSize, Function<T, String> position) {
        boolean hasMore = rows.size() > pageSize;
        List<T> items = List.copyOf(hasMore ? rows.subList(0, pageSize) : rows);
        return new ListSlice<>(items, hasMore ? position.apply(items.getLast()) : null);
    }
}
