package studywell.iam.infrastructure.web;

import java.util.Arrays;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.ResponseCookie;

final class RefreshCookie {

    private static final String NAME = "lp_refresh_token";

    private RefreshCookie() {
    }

    static String read(HttpServletRequest request) {
        if (request.getCookies() == null)
            return null;
        return Arrays.stream(request.getCookies())
            .filter(cookie -> NAME.equals(cookie.getName()))
            .map(Cookie::getValue)
            .findFirst()
            .orElse(null);
    }

    static void set(HttpServletResponse response, String value, long maxAge, boolean secure) {
        response.addHeader("Set-Cookie", cookie(value, maxAge, secure).toString());
    }

    static void clear(HttpServletResponse response, boolean secure) {
        response.addHeader("Set-Cookie", cookie("", 0, secure).toString());
    }

    private static ResponseCookie cookie(String value, long maxAge, boolean secure) {
        return ResponseCookie.from(NAME, value)
            .path("/api/auth")
            .httpOnly(true)
            .sameSite("Strict")
            .maxAge(maxAge)
            .secure(secure)
            .build();
    }
}
