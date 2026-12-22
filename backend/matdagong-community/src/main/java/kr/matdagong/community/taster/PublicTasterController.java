package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;

import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 로그인하지 않은 사람이 공유 링크로 연 맛객 프로필과 맛집 기록 작성자 이름·사진을 위한 맛객 API입니다(docs/planned-features.md 2장
 * 외부 공유, 2026-12-16). 토큰 없이 열리고(SecurityConfig의 GET /api/v1/public/**), 접속 IP마다 요청 수를
 * 제한합니다(PublicApiRateLimitFilter). 목록을 한꺼번에 긁어 가지 못하게 맛객 전체 목록은 주지 않고, 화면이 아는 계정 ID만
 * 최대 TasterService.MAX_IDS개까지 묻습니다(로그인한 GET /api/v1/tasters?ids=와 같은 규칙).
 */
@RestController
@RequestMapping("/api/v1/public/tasters")
public class PublicTasterController {
    private final TasterService tasters;

    public PublicTasterController(TasterService tasters) {
        this.tasters = tasters;
    }

    /**
     * ids는 쉼표로 이은 계정 UUID입니다. 비었거나 형식이 틀리거나 MAX_IDS개를 넘으면 400입니다. 응답은 로그인한 맛객 API와 같은
     * TasterView이고 보는 사람과 견주는 값은 null, 기록 수는 피하는 장소를 빼지 않은 공개 기록 수입니다(TasterService.publicTasters).
     */
    @GetMapping
    public List<TasterView> tasters(@RequestParam String ids) {
        return tasters.publicTasters(TasterController.parseIds(ids));
    }
}
