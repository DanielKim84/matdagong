package kr.matdagong.common.module;

/**
 * 맛객 한 명의 공개 기록 수입니다. 장소 모듈이 장소 DB에서 세고(TasterRecordCounts), 커뮤니티 모듈이 맛객 목록의 "기록 N곳"·분야
 * (식당·카페)·기록 있는 맛객 거르기에 씁니다. 계정마다 장소 하나에 기록은 하나라 기록 수가 곧 장소 수입니다.
 *
 * @param recordCount 공개 기록 수
 * @param cafeCount 그중 카페·디저트 가게(분류에 shared/app-rules.json place.cafeCategoryWords 낱말이 든 곳) 기록 수
 */
public record PublicRecordCounts(int recordCount, int cafeCount) {
    public static final PublicRecordCounts NONE = new PublicRecordCounts(0, 0);
}
