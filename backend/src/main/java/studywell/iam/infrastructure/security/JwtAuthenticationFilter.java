package studywell.iam.infrastructure.security;

import java.io.IOException;
import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

import studywell.iam.application.usecase.IamUseCase;

public final class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Pattern BEARER = Pattern.compile("(?i)^Bearer ([^\\s]+)$");
    private final JwtTokenProvider tokens;
    private final IamUseCase iam;
    private final RequestMatcher requiresBearer;

    public JwtAuthenticationFilter(
        JwtTokenProvider tokens,
        IamUseCase iam,
        RequestMatcher requiresBearer
    ) {
        this.tokens = tokens;
        this.iam = iam;
        this.requiresBearer = requiresBearer;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !requiresBearer.matches(request);
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain chain
    ) throws IOException, ServletException {
        String authorization = request.getHeader("Authorization");
        if (authorization != null) {
            var match = BEARER.matcher(authorization);
            if (match.matches()) {
                tokens
                    .verify(match.group(1))
                    .filter(
                        principal -> iam
                            .findActiveUser(principal.subject(), principal.familyId()) != null
                    )
                    .ifPresent(principal -> {
                        var context = SecurityContextHolder.createEmptyContext();
                        context.setAuthentication(
                            UsernamePasswordAuthenticationToken.authenticated(
                                principal,
                                null,
                                List.of()
                            )
                        );
                        SecurityContextHolder.setContext(context);
                    });
            }
        }
        chain.doFilter(request, response);
    }
}
