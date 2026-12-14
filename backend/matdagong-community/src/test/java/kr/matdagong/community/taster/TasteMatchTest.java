package kr.matdagong.community.taster;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.Set;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.taster.TasteMatch.MyTaste;
import org.junit.jupiter.api.Test;

/** 내가 고른 분류마다 겹친 비율을 같은 무게로 평균 내는 취향 % 계산(태그만 재료)을 확인합니다. */
class TasteMatchTest {
    private static final MyTaste RESTAURANT_AND_CAFE_LIKES = new MyTaste(Map.of(
            TasteTagGroup.CUISINE, Set.of("한식", "일식"),
            TasteTagGroup.TASTE, Set.of("매콤·얼큰"),
            TasteTagGroup.CAFE, Set.of("커피 맛집")));

    @Test
    void 분류마다_겹친_비율을_같은_무게로_평균_낸다() {
        // 음식 종류 1/2, 맛·특징 1/1, 카페·디저트 0/1 → (0.5 + 1 + 0) / 3
        assertThat(TasteMatch.percent(RESTAURANT_AND_CAFE_LIKES, List.of("한식", "매콤·얼큰")))
                .isEqualTo(50);
    }

    @Test
    void 맛객의_태그가_어느_분류든_내가_고른_분류는_모두_센다() {
        // 카페 태그만 고른 맛객도 내 음식 종류·맛·특징을 함께 셉니다(분야로 빼 주던 셈은 없앰): (0 + 0 + 1) / 3
        assertThat(TasteMatch.percent(RESTAURANT_AND_CAFE_LIKES, List.of("커피 맛집")))
                .isEqualTo(33);
        // 음식 종류 1/2, 맛·특징 0/1, 카페·디저트 1/1 → 50
        assertThat(TasteMatch.percent(RESTAURANT_AND_CAFE_LIKES, List.of("한식", "커피 맛집")))
                .isEqualTo(50);
    }

    @Test
    void 내가_고르지_않은_분류의_맛객_태그는_깎지_않는다() {
        MyTaste cafeOnly = new MyTaste(Map.of(TasteTagGroup.CAFE, Set.of("커피 맛집", "빵 맛집")));

        assertThat(TasteMatch.percent(cafeOnly, List.of("커피 맛집", "한식", "일식"))).isEqualTo(50);
    }

    @Test
    void 내_취향_태그가_없으면_null이다() {
        assertThat(TasteMatch.percent(new MyTaste(Map.of()), List.of("한식"))).isNull();
        assertThat(TasteMatch.percent(new MyTaste(Map.of(TasteTagGroup.CAFE, Set.of())), List.of("한식")))
                .isNull();
    }

    @Test
    void 결과는_0에서_100_사이_정수로_반올림한다() {
        MyTaste me = new MyTaste(Map.of(TasteTagGroup.CUISINE, Set.of("한식", "일식", "중식")));

        assertThat(TasteMatch.percent(me, List.of("한식"))).isEqualTo(33);
        assertThat(TasteMatch.percent(me, List.of("한식", "일식"))).isEqualTo(67);
    }
}
