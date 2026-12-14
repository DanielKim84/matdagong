package kr.matdagong.community.taster;

import java.util.Collection;
import java.util.Map;
import java.util.Set;
import kr.matdagong.common.tag.TasteTagGroup;

/**
 * 맛객 목록의 취향 %(나와의 취향 일치율)를 계산합니다. 재료는 취향 태그뿐입니다.
 * 내 취향 태그를 분류별로 묶고, 분류마다 (맛객 프로필 태그와 겹친 수 ÷ 내가 그 분류에서 고른 수)를 낸 뒤 내가 고른 분류의
 * 평균을 냅니다(분류마다 같은 무게). 내가 고르지 않은 분류는 세지 않습니다.
 * 맛객이 스스로 고르던 분야(식당·카페)와 그 분야 비교 몫은 분야 고르기를 없애며 뺐습니다(2026-12-11, 커뮤니티 V55).
 */
final class TasteMatch {
    private TasteMatch() {}

    /**
     * 내 취향(취향 태그, 맛객 프로필에 보이는 것과 같음)입니다.
     *
     * @param tags 분류별 취향 태그 이름입니다.
     */
    record MyTaste(Map<TasteTagGroup, Set<String>> tags) {}

    /** @return 0~100 정수. 내가 고른 취향 태그가 하나도 없으면(비교할 취향이 없음) null입니다. */
    static Integer percent(MyTaste me, Collection<String> tasterTags) {
        double ratioSum = 0;
        int counted = 0;
        for (Set<String> liked : me.tags().values()) {
            if (liked.isEmpty()) continue;
            long matched = liked.stream().filter(tasterTags::contains).count();
            ratioSum += (double) matched / liked.size();
            counted++;
        }
        if (counted == 0) return null;
        return (int) Math.round(ratioSum * 100 / counted);
    }
}
