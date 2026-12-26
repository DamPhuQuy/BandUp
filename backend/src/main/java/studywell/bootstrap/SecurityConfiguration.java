package studywell.bootstrap;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import com.auth0.jwt.algorithms.Algorithm;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.servlet.HandlerExceptionResolver;

import studywell.iam.application.usecase.IamUseCase;
import studywell.iam.infrastructure.security.CsrfValidationFilter;
import studywell.iam.infrastructure.security.JwtAuthenticationFilter;
import studywell.iam.infrastructure.security.JwtTokenProvider;
import studywell.iam.infrastructure.security.RequestGuardFilter;
import studywell.shared.exception.ApiException;

@Configuration
@SecurityScheme(
    name = "bearer",
    type = SecuritySchemeType.HTTP,
    scheme = "bearer",
    bearerFormat = "JWT")
public class SecurityConfiguration {

    private static final RequestMatcher SESSION = paths(
        "/api/auth/register",
        "/api/auth/login",
        "/api/auth/refresh"
    );
    private static final RequestMatcher PUBLIC_SESSION_POST =
        request -> "POST".equals(request.getMethod()) && SESSION.matches(request);
    private static final RequestMatcher GUARDED = new OrRequestMatcher(
        SESSION,
        paths(
            "/api/auth/me",
            "/api/auth/logout",
            "/api/history",
            "/api/exams/**",
            "/api/uploads/**",
            "/api/items/",
            "/api/items/*/**",
            "/api/practice/",
            "/api/practice/*/**"
        )
    );

    private static RequestMatcher paths(String... patterns) {
        return new OrRequestMatcher(
            Arrays.stream(patterns)
                .map(PathPatternRequestMatcher::pathPattern)
                .toArray(RequestMatcher[]::new)
        );
    }

    @Bean
    Algorithm accessTokenAlgorithm(
        @Value("${studywell.jwt-secret}")
        String secret
    ) {
        byte[] key = secret.getBytes(StandardCharsets.UTF_8);
        if (key.length < 32) {
            throw new IllegalStateException("JWT_SECRET must contain at least 32 bytes");
        }
        return Algorithm.HMAC256(key);
    }

    @Bean
    JwtTokenProvider jwtTokenProvider(
        Algorithm algorithm,
        @Value("${studywell.jwt-issuer}")
        String issuer,
        @Value("${studywell.jwt-audience}")
        String audience,
        @Value("${studywell.access-token-sec}")
        long accessSeconds
    ) {
        return new JwtTokenProvider(algorithm, issuer, audience, accessSeconds);
    }

    @Bean
    SecurityFilterChain securityFilterChain(
        HttpSecurity http,
        JwtTokenProvider tokens,
        IamUseCase iam,
        @Qualifier("handlerExceptionResolver")
        HandlerExceptionResolver exceptions
    ) throws Exception {
        RequestMatcher requiresBearer =
            request -> GUARDED.matches(request) && !PUBLIC_SESSION_POST.matches(request);
        return http
            .csrf(csrf -> csrf.disable())
            .formLogin(form -> form.disable())
            .httpBasic(basic -> basic.disable())
            .logout(logout -> logout.disable())
            .sessionManagement(
                session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS)
            )
            .addFilterBefore(
                new RequestGuardFilter(GUARDED, exceptions),
                UsernamePasswordAuthenticationFilter.class
            )
            .addFilterAfter(
                new JwtAuthenticationFilter(tokens, iam, requiresBearer),
                RequestGuardFilter.class
            )
            .addFilterAfter(new CsrfValidationFilter(exceptions), JwtAuthenticationFilter.class)
            .exceptionHandling(
                errors -> errors.authenticationEntryPoint(
                    (request, response, cause) -> exceptions.resolveException(
                        request,
                        response,
                        null,
                        GUARDED.matches(request)
                            ? new ApiException(
                                HttpStatus.UNAUTHORIZED,
                                "authentication_required",
                                "Your session has expired. Sign in again."
                            )
                            : new ApiException(
                                HttpStatus.NOT_FOUND,
                                "not_found",
                                "Page not found."
                            )
                    )
                )
            )
            .authorizeHttpRequests(
                routes -> routes
                    .requestMatchers(PUBLIC_SESSION_POST)
                    .permitAll()
                    .requestMatchers(
                        "/health",
                        "/api/config",
                        "/actuator/health",
                        "/api-docs",
                        "/swagger-ui/**",
                        "/v3/api-docs/**"
                    )
                    .permitAll()
                    .anyRequest()
                    .authenticated()
            )
            .build();
    }
}
