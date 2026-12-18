package studywell.shared.security;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class SecurityHeadersFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain chain
    ) throws ServletException, IOException {
        try {
            chain.doFilter(request, response);
        } finally {
            response.setHeader("X-Content-Type-Options", "nosniff");
            response.setHeader("Referrer-Policy", "same-origin");
            response.setHeader("X-Frame-Options", "DENY");
            response.setHeader(
                "Content-Security-Policy",
                "default-src 'self'; style-src 'self'; " +
                    "script-src 'self'; img-src 'self' data:; connect-src 'self'; " +
                    "form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
            );
            if (request.getRequestURI().startsWith("/api/") ||
                request.getRequestURI().equals("/health")) {
                response.setHeader("Cache-Control", "no-store");
            }
            if (request.isSecure()) {
                response.setHeader(
                    "Strict-Transport-Security",
                    "max-age=31536000; includeSubDomains"
                );
            }
        }
    }
}
