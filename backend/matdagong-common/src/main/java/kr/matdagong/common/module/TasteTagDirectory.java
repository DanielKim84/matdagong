package kr.matdagong.common.module;

import java.util.List;
import kr.matdagong.common.tag.TasteTagGroup;

/**
 * 장소 모듈이 커뮤니티 모듈의 태그 사전(taste_tags·taste_tag_groups)에 묻는 값입니다. 커뮤니티 모듈이 구현하고
 * (TasteTagDirectoryAdapter), 장소 모듈은 이 인터페이스만 압니다(TasterDirectory와 같은 방식). 태그 이름·분류·한도를 코드에 적어
 * 두지 않고 사전 하나만 보게 합니다(2026-12-17).
 */
public interface TasteTagDirectory {
    /**
     * 사전의 태그 모두입니다(숨긴 태그 포함, 이미 남은 기록을 고쳐 저장할 수 있게). 기록을 저장할 때 태그 이름으로 분류를 찾고(화면이
     * 보낸 분류를 믿지 않음), 사전에 없는 이름은 받지 않습니다.
     */
    List<DirectoryTag> tags();

    /** 기록 한 건에 이 분류로 붙일 수 있는 수입니다(taste_tag_groups.record_max, 관리자 "태그 관리"에서 고침). */
    int recordMax(TasteTagGroup group);

    /**
     * 태그 하나입니다. pickOneKey는 매장 이용 태그의 하나만 고르기 묶음으로, 같은 값끼리는 기록 하나에 하나만 남깁니다(예: 주차 편리·
     * 주차 어려움). 묶음이 없으면 null입니다.
     */
    record DirectoryTag(String name, TasteTagGroup group, String pickOneKey) {}
}
