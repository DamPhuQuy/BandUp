package studywell.iam.infrastructure.security;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

import studywell.shared.exception.ApiException;

public final class CsrfValidationFilter extends OncePerRequestFilter {

    private final HandlerExceptionResolver exceptions;

    public CsrfValidationFilter(HandlerExceptionResolver exceptions) {
        this.exceptions = exceptions;
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain chain
    ) throws ServletException, IOException {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (RequestGuardFilter.isMutation(request) &&
            authentication != null &&
            authentication.getPrincipal() instanceof AccessPrincipal principal) {
            String supplied = request.getHeader("X-CSRF-Token");
            if (supplied == null ||
                !MessageDigest.isEqual(
                    principal.csrf().getBytes(StandardCharsets.UTF_8),
                    supplied.getBytes(StandardCharsets.UTF_8)
                )) {
                exceptions.resolveException(
                    request,
                    response,
                    null,
                    new ApiException(
                        HttpStatus.FORBIDDEN,
                        "csrf_rejected",
                        "Phiên biểu mẫu đã hết hạn. Tải lại trang rồi thử lại."
                    )
                );
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
