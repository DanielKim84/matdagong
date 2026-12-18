package kr.matdagong.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import kr.matdagong.community.activity.UserActivityRecorder;
import kr.matdagong.community.activity.UserActivityRecorder.DeviceKind;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 맛다공 앱 요청이 잘 끝나면 그 맛객이 앱을 썼다고 남깁니다(관리자 사용자 현황·사용자 관리의 "마지막 사용"). 순서를 정하지 않아
 * Spring Security 뒤에서 돌므로, 토큰을 확인한 로그인 정보를 읽을 수 있습니다. 관리자 API·공개 API·사진 주소는 세지 않고, 실제로
 * 쓰는 일은 UserActivityRecorder가 한 사람당 1분에 한 번만 합니다. 남기다 실패해도 요청 응답에는 영향을 주지 않습니다.
 */
@Component
public class UserActivityFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(UserActivityFilter.class);
    private static final String APP_API_PREFIX = "/api/v1/";

    private final UserActivityRecorder recorder;

    public UserActivityFilter(UserActivityRecorder recorder) {
        this.recorder = recorder;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !path.startsWith(APP_API_PREFIX)
                || path.startsWith(ActiveLoginFilter.ADMIN_API_PREFIX)
                || path.startsWith(PublicApiRateLimitFilter.PUBLIC_API_PREFIX);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        chain.doFilter(request, response);
        if (response.getStatus() >= 400) return;
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication instanceof JwtAuthenticationToken token)) return;
        try {
            recorder.record(
                    UUID.fromString(token.getToken().getSubject()),
                    DeviceKind.fromUserAgent(request.getHeader(HttpHeaders.USER_AGENT)));
        } catch (RuntimeException exception) {
            log.warn("앱 사용 기록을 남기지 못했습니다: {}", exception.getMessage());
        }
    }
}
