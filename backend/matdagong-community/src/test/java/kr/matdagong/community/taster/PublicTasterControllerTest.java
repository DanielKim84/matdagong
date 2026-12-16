package kr.matdagong.community.taster;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Collections;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/** 공개 맛객 조회의 ids가 쉼표로 이은 계정 UUID인지, 최대 수를 넘거나 형식이 틀리면 400인지 DB 없이 확인합니다. */
class PublicTasterControllerTest {
    private static final UUID FIRST = UUID.fromString("30000000-0000-0000-0000-000000000001");
    private static final UUID SECOND = UUID.fromString("30000000-0000-0000-0000-000000000002");

    @Test
    void 쉼표로_이은_ID를_보낸_순서대로_겹치지_않게_읽는다() {
        assertThat(PublicTasterController.parseIds(SECOND + ", " + FIRST + "," + SECOND))
                .containsExactly(SECOND, FIRST);
    }

    @Test
    void 비었거나_형식이_틀리면_400이다() {
        for (String ids : new String[] {"", "not-a-uuid", FIRST + ",", FIRST + ",,"}) {
            assertThatThrownBy(() -> PublicTasterController.parseIds(ids))
                    .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                        assertThat(exception.getStatusCode().value()).isEqualTo(400);
                        assertThat(exception.getReason()).isEqualTo(PublicTasterController.INVALID_IDS);
                    });
        }
    }

    @Test
    void 최대_수를_넘으면_400이다() {
        StringBuilder ids = new StringBuilder();
        for (int index = 1; index <= TasterService.MAX_PUBLIC_IDS; index++) {
            if (index > 1) ids.append(',');
            ids.append(new UUID(0, index));
        }
        assertThat(PublicTasterController.parseIds(ids.toString())).hasSize(TasterService.MAX_PUBLIC_IDS);

        String tooMany = ids + "," + new UUID(0, TasterService.MAX_PUBLIC_IDS + 1);
        assertThatThrownBy(() -> PublicTasterController.parseIds(tooMany))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                                exception.getStatusCode().value())
                        .isEqualTo(400));
        // 같은 ID를 여러 번 보내면 한 명으로 셉니다.
        assertThat(PublicTasterController.parseIds(String.join(",", Collections.nCopies(30, FIRST.toString()))))
                .containsExactly(FIRST);
    }
}
