package kr.matdagong.common.tag;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** 분류 이름 변환과 분류별 한도(뚜렷한 분류 5개, 분위기 분류·피하고 싶은 조건 10개)를 확인합니다. */
class TasteTagGroupTest {
    @Test
    void 분류_이름은_그대로_바꾸고_모르는_값은_null이다() {
        assertThat(TasteTagGroup.fromName("CAFE")).isEqualTo(TasteTagGroup.CAFE);
        assertThat(TasteTagGroup.fromName("cafe")).isNull();
        assertThat(TasteTagGroup.fromName("DESSERT")).isNull();
        assertThat(TasteTagGroup.fromName("MENU")).isNull();
        assertThat(TasteTagGroup.fromName(null)).isNull();
    }

    @Test
    void 분위기_분류와_피하고_싶은_조건은_10개까지_고른다() {
        assertThat(TasteTagGroup.TRAVEL.maxSelections()).isEqualTo(10);
        assertThat(TasteTagGroup.MOOD.maxSelections()).isEqualTo(10);
        assertThat(TasteTagGroup.OCCASION.maxSelections()).isEqualTo(10);
        assertThat(TasteTagGroup.CUISINE.maxSelections()).isEqualTo(5);
        assertThat(TasteTagGroup.TASTE.maxSelections()).isEqualTo(5);
        assertThat(TasteTagGroup.CAFE.maxSelections()).isEqualTo(5);
        assertThat(TasteTagGroup.VISIT.maxSelections()).isEqualTo(10);
        assertThat(TasteTagGroup.CAFE.label()).isEqualTo("카페·디저트");
    }
}
