package kr.matdagong.place.profile;

import java.util.List;
import kr.matdagong.common.module.TasteTagDirectory;
import kr.matdagong.common.tag.TasteTagGroup;

/**
 * 장소 모듈 테스트가 커뮤니티 태그 사전 대신 쓰는 태그입니다. 매장 이용 태그 중 주차 두 개만 하나만 고르기 묶음이고, 분류마다 기록에 고를
 * 수 있는 수는 모두 recordMax입니다.
 */
public record TestTasteTagDirectory(List<DirectoryTag> tags, int recordMax) implements TasteTagDirectory {
    public static TestTasteTagDirectory standard() {
        return new TestTasteTagDirectory(
                List.of(
                        new DirectoryTag("국물이 진한", TasteTagGroup.TASTE, null),
                        new DirectoryTag("담백한", TasteTagGroup.TASTE, null),
                        new DirectoryTag("주차 편리", TasteTagGroup.VISIT, "PARKING"),
                        new DirectoryTag("주차 어려움", TasteTagGroup.VISIT, "PARKING"),
                        new DirectoryTag("웨이팅 있는 곳", TasteTagGroup.VISIT, null),
                        new DirectoryTag("노키즈존", TasteTagGroup.VISIT, null)),
                5);
    }

    /** 분류마다 고를 수 있는 수만 바꾼 사전입니다. */
    public TestTasteTagDirectory withRecordMax(int max) {
        return new TestTasteTagDirectory(tags, max);
    }

    @Override
    public int recordMax(TasteTagGroup group) {
        return recordMax;
    }
}
