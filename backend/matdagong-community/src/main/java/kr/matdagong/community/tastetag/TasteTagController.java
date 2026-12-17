package kr.matdagong.community.tastetag;

import static kr.matdagong.community.tastetag.TasteTagModels.*;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 가입·프로필 편집·기록하기·발견 필터와 공유 링크 화면이 함께 쓰는 태그 사전입니다. 누구에게나 같은 공통 정보라 로그인 없이
 * 읽습니다(공개 API, SecurityConfig.PUBLIC_API). 로그인한 앱도 같은 주소를 씁니다.
 */
@RestController
@RequestMapping("/api/v1/public/taste-tags")
public class TasteTagController {
    private final TasteTagService tags;

    public TasteTagController(TasteTagService tags) {
        this.tags = tags;
    }

    @GetMapping
    public TasteTagCatalog catalog() {
        return tags.catalog();
    }
}
