package kr.matdagong.api;

import java.util.stream.Stream;
import kr.matdagong.place.media.PlaceMediaUrls;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;

/** 맛다공 API는 공통 인증 서버가 발급한 맛다공 client용 access token만, 관리자 API는 관리자 client용 ADMIN 토큰만 받고, 허용 목록 밖의 주소는 막습니다. */
@Configuration
public class SecurityConfig {
    /**
     * img 태그가 토큰 없이 여는 사진 주소입니다. 기록·메뉴 사진(PlaceMediaUrls)과 프로필·배경 사진(ProfileMediaUrls) 모두
     * 무작위 ID의 고정 주소라 주소를 받은 사람만 열 수 있고, 누가 어떤 사진 주소를 받는지는 각 응답이 정합니다.
     */
    static final String[] PUBLIC_PATHS = {
        "/media/" + PlaceMediaUrls.RECORD_PHOTO + "/**",
        "/media/" + PlaceMediaUrls.MENU_PHOTO + "/**",
        "/media/profiles/**"
    };

    /**
     * 로그인하지 않은 사람이 공유 링크로 연 맛집 상세·맛객 프로필이 읽는 API입니다(PublicPlaceController·PublicTasterController,
     * docs/planned-features.md 2-3). GET만 열고 공개 기록만 돌려주며, 접속 IP마다 요청 수를 제한합니다(PublicApiRateLimitFilter).
     */
    static final String PUBLIC_API = PublicApiRateLimitFilter.PUBLIC_API_PREFIX + "**";

    /** 관리자 API 주소입니다(adminApiSecurity). 로그인 확인은 ActiveLoginFilter가 관리자용 주소로 묻습니다. */
    static final String ADMIN_API = ActiveLoginFilter.ADMIN_API_PREFIX + "**";

    /** 상태 확인과 Spring 오류 응답 주소도 인증 없이 엽니다. */
    private static final String[] ALWAYS_PUBLIC = {"/actuator/health", "/actuator/info", "/error"};

    @Bean
    JwtDecoder matdagongJwtDecoder(
            @Value("${dagong.auth.issuer}") String issuer, @Value("${dagong.auth.client-id}") String clientId) {
        return MatdagongJwtDecoders.create(issuer, clientId);
    }

    /**
     * 다공 관리자 서버(dagong-admin)가 부르는 관리자 API입니다. 관리자 화면 client에 발급되고 roles 클레임에 ADMIN이 있는 토큰만
     * 받습니다. audience가 달라 맛다공 앱 토큰은 여기서 401이고, 관리자 토큰은 아래 기본 규칙에서 401이라 앱 주소를 부르지 못합니다.
     */
    @Bean
    @Order(0)
    SecurityFilterChain adminApiSecurity(
            HttpSecurity http,
            @Value("${dagong.auth.issuer}") String issuer,
            @Value("${dagong.auth.admin-client-id}") String adminClientId)
            throws Exception {
        JwtGrantedAuthoritiesConverter roles = new JwtGrantedAuthoritiesConverter();
        roles.setAuthoritiesClaimName("roles");
        roles.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(roles);
        http.securityMatcher(ADMIN_API)
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().hasRole("ADMIN"))
                .oauth2ResourceServer(resourceServer ->
                        resourceServer.jwt(jwt -> jwt.decoder(MatdagongJwtDecoders.create(issuer, adminClientId))
                                .jwtAuthenticationConverter(converter)));
        return http.build();
    }

    /**
     * 공개 API만 따로 맡는 규칙으로, 아래 기본 규칙보다 먼저 봅니다. GET만 토큰 없이 열고 다른 방법은 거부합니다. 토큰을 읽지
     * 않으므로(resource server를 붙이지 않음) 로그인했던 브라우저가 만료된 토큰을 함께 보내도 401로 막히지 않고 같은 공개 응답을
     * 받습니다. 공개 컨트롤러는 로그인 계정을 쓰지 않습니다.
     */
    @Bean
    @Order(1)
    SecurityFilterChain publicApiSecurity(HttpSecurity http) throws Exception {
        http.securityMatcher(PUBLIC_API)
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.requestMatchers(HttpMethod.GET, PUBLIC_API)
                        .permitAll()
                        .anyRequest()
                        .denyAll());
        return http.build();
    }

    /** /api/v1/** 는 맛다공 access token이 있어야 하고, 사진·상태 확인 주소만 토큰 없이 엽니다. 그 밖의 주소는 거부합니다. */
    @Bean
    @Order(2)
    SecurityFilterChain matdagongApiSecurity(HttpSecurity http) throws Exception {
        String[] permitted =
                Stream.concat(Stream.of(PUBLIC_PATHS), Stream.of(ALWAYS_PUBLIC)).toArray(String[]::new);
        http.csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.requestMatchers(permitted)
                        .permitAll()
                        .requestMatchers("/api/v1/**")
                        .authenticated()
                        .anyRequest()
                        .denyAll())
                .oauth2ResourceServer(resourceServer -> resourceServer.jwt(Customizer.withDefaults()));
        return http.build();
    }
}
