package kr.matdagong.place.profile;

import java.util.UUID;
import java.util.stream.Stream;
import kr.matdagong.common.module.TasterDirectory;
import org.springframework.stereotype.Component;

/**
 * 보는 사람에게 보여 주지 않을 맛객 ID를 커뮤니티 모듈에서 바로 읽습니다(TasterDirectory): 신고가 쌓여 모두에게 가려진 맛객과, 보는
 * 사람이 차단한 맛객(2026-12-29)입니다. 장소 목록·상세·지도·수 세기가 모두 이 묶음으로 기록을 빼므로 차단도 같은 곳에서 함께 빠집니다.
 * 같은 서버 안의 함수 호출이라 가리거나 차단하는 즉시 화면에서 빠집니다. 장소 SQL의 {@code = ANY(?::uuid[])}에 넣을 문자열 배열로 돌려줍니다.
 */
@Component
public class HiddenTasters {
    private final TasterDirectory tasters;

    public HiddenTasters(TasterDirectory tasters) {
        this.tasters = tasters;
    }

    /**
     * 조회하는 사람 본인은 자기 기록을 계속 볼 수 있게 뺍니다. viewerId가 null이면(로그인하지 않은 공개 보기, PublicPlaceController)
     * 뺄 본인이 없으므로 가린 맛객을 모두 담고, 차단한 맛객은 없습니다.
     */
    public String[] idsExcept(UUID viewerId) {
        return Stream.concat(tasters.hiddenTasters().stream(), tasters.blockedTasters(viewerId).stream())
                .filter(id -> !id.equals(viewerId))
                .distinct()
                .map(UUID::toString)
                .toArray(String[]::new);
    }
}
