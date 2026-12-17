package kr.matdagong.common.tag;

/**
 * 취향 태그의 분류입니다. DB의 tag_group 값과 API JSON 값이 이 이름 그대로입니다. 분류 코드 목록의 기준은 커뮤니티 DB
 * taste_tag_groups이고(태그 사전·태그 제안이 외래 키로 가리킴), 분류마다 고를 수 있는 수도 그 표에 둡니다(관리자 "태그 관리"에서
 * 고침, 커뮤니티 TagGroupLimits). 여기에는 동작과 묶인 코드와 오류 문구용 이름만 둡니다. 이름은 화면 models/tasteTags.ts와 같습니다.
 */
public enum TasteTagGroup {
    /** 식당 기록에 보임(화면 기록하기는 가게 분류로 식당·카페를 정함) */
    CUISINE("음식 종류"),
    /** 식당 기록에 보임(화면 기록하기는 가게 분류로 식당·카페를 정함) */
    TASTE("맛·특징"),
    /** 카페·디저트 가게 기록에 보임(카페 종류와 빵·디저트를 한 분류로 둠) */
    CAFE("카페·디저트"),
    /** 모든 가게 기록에 보임 */
    TRAVEL("여행·나들이"),
    /** 모든 가게 기록에 보임 */
    MOOD("뷰·분위기"),
    /** 모든 가게 기록에 보임 */
    OCCASION("누구와·언제"),
    /** 주차·웨이팅처럼 메뉴가 아닌 매장 이용 조건입니다. 기록의 매장 이용 조건과 피하고 싶은 조건에만 씁니다(기록에 따로 저장). */
    VISIT("매장 이용");

    private final String label;

    TasteTagGroup(String label) {
        this.label = label;
    }

    /** 오류 문구에 쓰는 화면 이름입니다. */
    public String label() {
        return label;
    }
}
