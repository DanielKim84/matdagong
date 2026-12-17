package kr.matdagong.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** 공개 API 요청 수 제한이 IP마다 한 칸 안의 수를 세어 429로 막고, 칸이 지나면 다시 받으며, 끝난 칸을 정리하는지 확인합니다. */
class PublicApiRateLimitFilterTest {
    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final AtomicLong now = new AtomicLong(1_000_000);
    private final AtomicInteger forwarded = new AtomicInteger();
    private final PublicApiRateLimitFilter filter = new PublicApiRateLimitFilter(3, WINDOW, now::get);

    @Test
    void 한_칸_안에서_한도를_넘으면_429와_한국어_안내로_막는다() throws Exception {
        for (int count = 0; count < 3; count++) {
            assertThat(run("/api/v1/public/places/a", "10.0.0.1").getStatus()).isEqualTo(200);
        }
        now.addAndGet(20_000);

        MockHttpServletResponse blocked = run("/api/v1/public/tasters", "10.0.0.1");

        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getContentType()).startsWith("application/problem+json");
        assertThat(blocked.getContentAsString())
                .contains("\"detail\":\"" + PublicApiRateLimitFilter.TOO_MANY_REQUESTS + "\"");
        // 칸이 끝나기까지 남은 40초를 알려 줍니다.
        assertThat(blocked.getHeader("Retry-After")).isEqualTo("40");
        assertThat(forwarded).hasValue(3);
        // 다른 IP는 따로 셉니다.
        assertThat(run("/api/v1/public/places/a", "10.0.0.2").getStatus()).isEqualTo(200);
    }

    @Test
    void 칸이_지나면_다시_받고_끝난_칸은_정리한다() throws Exception {
        for (int count = 0; count < 4; count++) run("/api/v1/public/places/a", "10.0.0.1");
        run("/api/v1/public/places/a", "10.0.0.2");
        assertThat(filter.trackedAddresses()).isEqualTo(2);

        now.addAndGet(WINDOW.toMillis());

        assertThat(run("/api/v1/public/places/a", "10.0.0.1").getStatus()).isEqualTo(200);
        assertThat(filter.trackedAddresses()).isOne();
    }

    @Test
    void 공개_API가_아닌_요청은_세지_않는다() throws Exception {
        for (int count = 0; count < 5; count++) {
            assertThat(run("/api/v1/places", "10.0.0.1").getStatus()).isEqualTo(200);
        }
        assertThat(filter.trackedAddresses()).isZero();
    }

    @Test
    void 누구에게나_같은_공통_정보는_세지_않는다() throws Exception {
        for (int count = 0; count < 5; count++) {
            assertThat(run("/api/v1/public/taste-tags", "10.0.0.1").getStatus()).isEqualTo(200);
            assertThat(run("/api/v1/public/app-settings", "10.0.0.1").getStatus())
                    .isEqualTo(200);
            assertThat(run("/api/v1/public/subscription-plans", "10.0.0.1").getStatus())
                    .isEqualTo(200);
            assertThat(run("/api/v1/public/policies/terms", "10.0.0.1").getStatus())
                    .isEqualTo(200);
        }
        assertThat(filter.trackedAddresses()).isZero();
    }

    private MockHttpServletResponse run(String path, String remoteAddress) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
        request.setRemoteAddr(remoteAddress);
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, (req, res) -> forwarded.incrementAndGet());
        return response;
    }
}
