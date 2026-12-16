package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 로그인하지 않은 사람이 공유 링크로 연 맛객 프로필과 맛집 기록 작성자 이름·사진을 위한 맛객 API입니다(docs/planned-features.md 2장
 * 외부 공유, 2026-12-16). 토큰 없이 열리고(SecurityConfig의 GET /api/v1/public/**), 접속 IP마다 요청 수를
 * 제한합니다(PublicApiRateLimitFilter). 목록을 한꺼번에 긁어 가지 못하게 맛객 전체 목록은 주지 않고, 화면이 아는 계정 ID만
 * 최대 TasterService.MAX_PUBLIC_IDS개까지 묻습니다.
 */
@RestController
@RequestMapping("/api/v1/public/tasters")
public class PublicTasterController {
    static final String INVALID_IDS = "맛객 ID를 확인해 주세요.";

    private final TasterService tasters;

    public PublicTasterController(TasterService tasters) {
        this.tasters = tasters;
    }

    /**
     * ids는 쉼표로 이은 계정 UUID입니다. 비었거나 형식이 틀리거나 MAX_PUBLIC_IDS개를 넘으면 400입니다. 응답은 로그인한 맛객
     * 목록(GET /api/v1/tasters)과 같은 TasterView이고 보는 사람과 견주는 값은 null입니다(TasterService.publicTasters).
     */
    @GetMapping
    public List<TasterView> tasters(@RequestParam String ids) {
        return tasters.publicTasters(parseIds(ids));
    }

    /** 같은 ID를 여러 번 보내도 한 번만 묻고, 보낸 순서를 지킵니다. */
    static Set<UUID> parseIds(String ids) {
        Set<UUID> accountIds = new LinkedHashSet<>();
        for (String part : ids.split(",", -1)) {
            try {
                accountIds.add(UUID.fromString(part.trim()));
            } catch (IllegalArgumentException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_IDS);
            }
            if (accountIds.size() > TasterService.MAX_PUBLIC_IDS) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "맛객은 한 번에 " + TasterService.MAX_PUBLIC_IDS + "명까지 볼 수 있어요.");
            }
        }
        return accountIds;
    }
}
