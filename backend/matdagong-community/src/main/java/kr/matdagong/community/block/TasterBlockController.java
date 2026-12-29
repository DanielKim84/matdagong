package kr.matdagong.community.block;

import static kr.matdagong.community.block.BlockModels.*;

import java.util.UUID;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 맛객 프로필의 "차단하기"와 설정 "차단한 맛객" 목록·차단 풀기입니다(TasterBlockService). */
@RestController
public class TasterBlockController {
    private final TasterBlockService blocks;

    public TasterBlockController(TasterBlockService blocks) {
        this.blocks = blocks;
    }

    @PutMapping("/api/v1/tasters/{tasterId}/block")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void block(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID tasterId) {
        blocks.block(AuthenticatedAccount.id(jwt), tasterId);
    }

    @DeleteMapping("/api/v1/tasters/{tasterId}/block")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID tasterId) {
        blocks.unblock(AuthenticatedAccount.id(jwt), tasterId);
    }

    /** 최근에 차단한 맛객부터 20명씩. cursor는 앞 묶음의 nextCursor입니다. */
    @GetMapping("/api/v1/users/me/blocked-tasters")
    public ListSlice<BlockedTasterView> blocked(
            @AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String cursor) {
        return blocks.blocked(AuthenticatedAccount.id(jwt), cursor);
    }
}
