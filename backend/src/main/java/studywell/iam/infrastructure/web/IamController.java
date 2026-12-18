package studywell.iam.infrastructure.web;

import java.time.Instant;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import studywell.iam.application.dto.TokenResult;
import studywell.iam.application.dto.User;
import studywell.iam.application.usecase.IamUseCase;
import studywell.iam.infrastructure.security.AccessPrincipal;
import studywell.shared.exception.ApiException;

@RestController
@RequestMapping("/api/auth")
public class IamController {

    private final IamUseCase iam;
    private final boolean secureCookies;

    public IamController(
        IamUseCase iam,
        @Value("${studywell.secure-cookies}")
        boolean secureCookies
    ) {
        this.iam = iam;
        this.secureCookies = secureCookies;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(
        @RequestBody
        RegisterRequest body,
        HttpServletRequest request,
        HttpServletResponse response
    ) {
        TokenResult tokens = iam.register(
            body.email(),
            body.displayName(),
            body.password()
        );
        iam.revokePreviousCookie(RefreshCookie.read(request));
        setRefreshCookie(response, tokens);
        return ResponseEntity.status(HttpStatus.CREATED).body(AuthResponse.of(tokens));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(
        @RequestBody
        LoginRequest body,
        HttpServletRequest request,
        HttpServletResponse response
    ) {
        TokenResult tokens = iam.login(body.email(), body.password());
        iam.revokePreviousCookie(RefreshCookie.read(request));
        setRefreshCookie(response, tokens);
        return ResponseEntity.ok(AuthResponse.of(tokens));
    }

    @SecurityRequirement(name = "bearer")
    @GetMapping("/me")
    public ResponseEntity<MeResponse> current(
        @AuthenticationPrincipal
        AccessPrincipal principal
    ) {
        return ResponseEntity.ok(new MeResponse(iam.user(principal.subject()), principal.csrf()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(
        HttpServletRequest request,
        HttpServletResponse response
    ) {
        TokenResult tokens = iam.refresh(RefreshCookie.read(request));
        if (tokens == null) {
            RefreshCookie.clear(response, secureCookies);
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "refresh_token_invalid",
                "Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục."
            );
        }
        setRefreshCookie(response, tokens);
        return ResponseEntity.ok(AuthResponse.of(tokens));
    }

    private void setRefreshCookie(HttpServletResponse response, TokenResult tokens) {
        long remaining = Math.max(0, tokens.refreshExpiresAt() - Instant.now().getEpochSecond());
        RefreshCookie.set(response, tokens.refreshToken(), remaining, secureCookies);
    }

    @SecurityRequirement(name = "bearer")
    @PostMapping("/logout")
    public ResponseEntity<OkResponse> logout(
        @AuthenticationPrincipal
        AccessPrincipal principal,
        HttpServletResponse response
    ) {
        iam.logout(principal.familyId());
        RefreshCookie.clear(response, secureCookies);
        return ResponseEntity.ok(new OkResponse(true));
    }

    public record AuthResponse(User user, String accessToken, String csrfToken) {
        static AuthResponse of(TokenResult tokens) {
            return new AuthResponse(tokens.user(), tokens.accessToken(), tokens.csrfToken());
        }
    }

    public record MeResponse(User user, String csrfToken) {
    }

    public record OkResponse(boolean ok) {
    }
}
