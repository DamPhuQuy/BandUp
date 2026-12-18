package studywell.iam.infrastructure.security;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Set;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

import studywell.shared.exception.ApiException;

public final class RequestGuardFilter extends OncePerRequestFilter {

    private static final int MAX_JSON_BODY_BYTES = 256 * 1024;
    private static final Set<String> READ_METHODS = Set.of("GET", "HEAD", "OPTIONS");
    private final RequestMatcher guardedRoutes;
    private final HandlerExceptionResolver exceptions;

    public RequestGuardFilter(RequestMatcher guardedRoutes, HandlerExceptionResolver exceptions) {
        this.guardedRoutes = guardedRoutes;
        this.exceptions = exceptions;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !guardedRoutes.matches(request);
    }

    static boolean isMutation(HttpServletRequest request) {
        return !READ_METHODS.contains(request.getMethod());
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain chain
    ) throws ServletException, IOException {
        HttpServletRequest limited;
        try {
            limited = limitPostBody(request);
            if (isMutation(limited) && !sameOrigin(limited)) {
                throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "origin_rejected",
                    "Nguồn gửi request không hợp lệ."
                );
            }
        } catch (ApiException exception) {
            exceptions.resolveException(request, response, null, exception);
            return;
        }
        chain.doFilter(limited, response);
    }

    private static boolean sameOrigin(HttpServletRequest request) {
        String value = request.getHeader("Origin");
        if (value == null || value.isBlank())
            value = request.getHeader("Referer");
        String host = request.getHeader("Host");
        if (value == null || host == null)
            return false;
        try {
            URI origin = URI.create(value);
            URI hostUri = URI.create((request.isSecure() ? "https://" : "http://") + host);
            int originPort =
                origin.getPort() == -1 ? defaultPort(origin.getScheme()) : origin.getPort();
            int hostPort =
                hostUri.getPort() == -1 ? defaultPort(hostUri.getScheme()) : hostUri.getPort();
            return (("http".equals(origin.getScheme()) || "https".equals(origin.getScheme())) &&
                origin.getHost() != null &&
                hostUri.getHost() != null &&
                origin.getHost().equalsIgnoreCase(hostUri.getHost()) &&
                originPort == hostPort);
        } catch (RuntimeException exception) {
            return false;
        }
    }

    private static int defaultPort(String scheme) {
        return "https".equalsIgnoreCase(scheme) ? 443 : 80;
    }

    private static HttpServletRequest limitPostBody(HttpServletRequest request) throws IOException {
        if (!"POST".equalsIgnoreCase(request.getMethod()) ||
            "/api/uploads".equals(request.getRequestURI()) ||
            (request.getContentType() != null &&
                request.getContentType().toLowerCase().startsWith("multipart/"))) {
            return request;
        }
        byte[] body = request.getInputStream().readNBytes(MAX_JSON_BODY_BYTES + 1);
        if (body.length > MAX_JSON_BODY_BYTES) {
            throw new ApiException(
                HttpStatus.PAYLOAD_TOO_LARGE,
                "request_too_large",
                "Request vượt giới hạn dung lượng."
            );
        }
        return new HttpServletRequestWrapper(request) {
            @Override
            public ServletInputStream getInputStream() {
                ByteArrayInputStream input = new ByteArrayInputStream(body);
                return new ServletInputStream() {
                    @Override
                    public int read() {
                        return input.read();
                    }

                    @Override
                    public boolean isFinished() {
                        return input.available() == 0;
                    }

                    @Override
                    public boolean isReady() {
                        return true;
                    }

                    @Override
                    public void setReadListener(ReadListener listener) {
                        throw new UnsupportedOperationException();
                    }
                };
            }

            @Override
            public BufferedReader getReader() {
                return new BufferedReader(
                    new InputStreamReader(getInputStream(), StandardCharsets.UTF_8)
                );
            }

            @Override
            public int getContentLength() {
                return body.length;
            }

            @Override
            public long getContentLengthLong() {
                return body.length;
            }
        };
    }
}
