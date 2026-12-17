package kr.matdagong.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 로그인 없이 열리는 공개 API(/api/v1/public/**, SecurityConfig.publicApiSecurity)에서 목록을 한꺼번에 긁어 가지 못하게 접속 IP마다
 * 정해 둔 시간(기본 1분) 안의 요청 수를 셉니다(docs/planned-features.md 2-3). 넘으면 컨트롤러에 닿기 전에 429와 한국어 안내로
 * 끊습니다. 서버 하나의 메모리에서 세므로 서버를 여러 대로 늘리면 대수만큼 더 받게 됩니다(그때 공용 저장소로 옮김).
 *
 * <p>시간 칸은 IP마다 첫 요청 때 시작하는 고정 칸이라, 칸이 바뀌는 순간 앞뒤로 최대 두 배까지 받을 수 있습니다. 공유 링크 한 번에
 * 요청 몇 개면 되므로 이 정도 느슨함은 받아들입니다. 기억하는 IP는 시간 칸이 끝나면 정리하므로(한 칸 길이마다 한 번) 메모리는
 * 최근 한 칸 안에 들어온 IP 수만큼만 씁니다.
 *
 * <p>누구에게나 같은 공통 정보(태그 사전·안내 문장·구독 상품·약관, {@link #SHARED_INFO_PATHS})는 세지 않습니다. 긁어 갈 목록이 아니고
 * 서버가 1분씩 담아 두어 부담이 작은데, 로그인한 앱도 앱을 열 때마다 받으므로 세면 같은 IP(회사·프록시)의 사용자들이 함께 막힙니다.
 *
 * <p>IP는 request.getRemoteAddr()만 씁니다. X-Forwarded-For는 누구나 꾸며 보낼 수 있어 지금은 믿지 않습니다. 배포 뒤 로드 밸런서나
 * 프록시 뒤에 두면 모든 요청이 프록시 IP 하나로 보여 함께 막히므로, 그때는 믿을 프록시를 정해 server.forward-headers-strategy
 * (또는 Tomcat RemoteIpValve의 trusted proxies)로 getRemoteAddr()가 실제 접속 IP를 돌려주게 해야 합니다.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class PublicApiRateLimitFilter extends OncePerRequestFilter {
    /** 공개 API 경로 앞부분입니다. SecurityConfig.PUBLIC_API와 같은 범위이고, ActiveLoginFilter도 이 경로를 건너뜁니다. */
    static final String PUBLIC_API_PREFIX = "/api/v1/public/";
    /** 세지 않는 공통 정보 주소 앞부분입니다. 새 공통 정보 API를 만들면 여기에 더합니다. */
    static final List<String> SHARED_INFO_PATHS = List.of(
            PUBLIC_API_PREFIX + "taste-tags",
            PUBLIC_API_PREFIX + "app-settings",
            PUBLIC_API_PREFIX + "subscription-plans",
            PUBLIC_API_PREFIX + "policies/");
    /** 429 응답 문구입니다. */
    static final String TOO_MANY_REQUESTS = "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.";
    /** Spring MVC에 닿기 전에 끊으므로 ApiExceptionHandler와 같은 ProblemDetail 모양을 직접 씁니다(RequestSizeLimitFilter와 같음). */
    private static final String TOO_MANY_REQUESTS_BODY =
            """
            {"type":"about:blank","title":"Too Many Requests","status":429,"detail":"%s"}
            """
                    .formatted(TOO_MANY_REQUESTS)
                    .strip();

    private final int maxRequests;
    private final long windowMillis;
    private final LongSupplier clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();
    private final AtomicLong lastCleanupAt = new AtomicLong();

    @Autowired
    public PublicApiRateLimitFilter(
            @Value("${dagong.public-api.rate-limit.requests}") int maxRequests,
            @Value("${dagong.public-api.rate-limit.window}") Duration window) {
        this(maxRequests, window, System::currentTimeMillis);
    }

    PublicApiRateLimitFilter(int maxRequests, Duration window, LongSupplier clock) {
        this.maxRequests = maxRequests;
        this.windowMillis = window.toMillis();
        this.clock = clock;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !path.startsWith(PUBLIC_API_PREFIX) || SHARED_INFO_PATHS.stream().anyMatch(path::startsWith);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long now = clock.getAsLong();
        removeEndedWindows(now);
        // compute는 같은 IP 요청을 차례로 처리하므로 동시에 와도 수를 빠뜨리지 않습니다.
        Window window = windows.compute(
                request.getRemoteAddr(),
                (address, current) -> current == null || current.endsAt(windowMillis) <= now
                        ? new Window(now, 1)
                        : new Window(current.startedAt(), current.count() + 1));
        if (window.count() <= maxRequests) {
            chain.doFilter(request, response);
            return;
        }
        long retryAfterSeconds = Math.max(1, (window.endsAt(windowMillis) - now + 999) / 1000);
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds));
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(TOO_MANY_REQUESTS_BODY);
    }

    /** 끝난 시간 칸을 한 칸 길이마다 한 번 지웁니다. 여러 요청이 같은 순간에 와도 한 요청만 정리합니다. */
    private void removeEndedWindows(long now) {
        long last = lastCleanupAt.get();
        if (now - last < windowMillis || !lastCleanupAt.compareAndSet(last, now)) return;
        windows.values().removeIf(window -> window.endsAt(windowMillis) <= now);
    }

    /** 지금 기억하는 IP 수입니다(정리 확인용 테스트). */
    int trackedAddresses() {
        return windows.size();
    }

    /** IP 하나의 지금 시간 칸: 시작 시각(ms)과 그 안의 요청 수입니다. */
    private record Window(long startedAt, int count) {
        long endsAt(long windowMillis) {
            return startedAt + windowMillis;
        }
    }
}
