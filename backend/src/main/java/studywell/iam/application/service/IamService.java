package studywell.iam.application.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import studywell.iam.application.dto.TokenResult;
import studywell.iam.application.dto.User;
import studywell.iam.application.port.AccessTokenIssuer;
import studywell.iam.application.port.IamRepository;
import studywell.iam.application.usecase.IamUseCase;
import studywell.iam.domain.model.AccountPolicy;
import studywell.shared.exception.DomainException;
import studywell.shared.exception.DomainException.Kind;

@Service
public class IamService implements IamUseCase {

    private static final Base64.Encoder BASE64 = Base64.getUrlEncoder().withoutPadding();
    private static final SecureRandom RANDOM = new SecureRandom();

    private final IamRepository repository;
    private final TransactionTemplate transactions;
    private final AccessTokenIssuer tokenProvider;
    private final PasswordEncoder passwordEncoder;
    private final long refreshTtlSeconds;
    private final String dummyHash;

    public IamService(
        IamRepository repository,
        TransactionTemplate transactions,
        AccessTokenIssuer tokenProvider,
        PasswordEncoder passwordEncoder,
        @Value("${studywell.refresh-token-hours}")
        long refreshTokenHours
    ) {
        this.repository = repository;
        this.transactions = transactions;
        this.tokenProvider = tokenProvider;
        this.passwordEncoder = passwordEncoder;
        this.refreshTtlSeconds = Math.max(1, Math.min(refreshTokenHours, 24 * 30)) * 3600;
        this.dummyHash = passwordEncoder.encode(randomToken());
    }

    @Override
    public TokenResult register(String inputEmail, String inputName, String password) {
        String email = AccountPolicy.normalizeEmail(inputEmail);
        String displayName = AccountPolicy.registrationName(email, inputName, password);
        String userId = UUID.randomUUID().toString();
        String hash = passwordEncoder.encode(password);
        return transactions.execute(status -> {
            repository.insertUser(userId, email, displayName, hash);
            return createTokens(userId);
        });
    }

    @Override
    public TokenResult login(String inputEmail, String password) {
        String email = AccountPolicy.normalizeEmail(inputEmail);
        if (password == null || password.length() > 128 || !AccountPolicy.validEmail(email)) {
            passwordEncoder.matches("invalid-login-value", dummyHash);
            throw invalidCredentials();
        }
        var account = repository.findAccount(email);
        if (!passwordEncoder.matches(password, account == null ? dummyHash : account.passwordHash())
            || account == null) {
            throw invalidCredentials();
        }
        return transactions.execute(status -> createTokens(account.id()));
    }

    @Override
    public User findActiveUser(String userId, String familyId) {
        return repository.findActiveUser(userId, familyId, nowSeconds());
    }

    @Override
    public User user(String userId) {
        return repository.findUser(userId);
    }

    @Override
    public TokenResult refresh(String rawToken) {
        if (rawToken == null || rawToken.isBlank())
            return null;
        String digest = digest(rawToken);
        return repository.withLockedRefreshToken(digest, token -> {
            long now = nowSeconds();
            User user = token.activeAt(now) ? repository.findUser(token.userId()) : null;
            String replacement = randomToken();
            if (user == null) {
                repository.revokeFamily(token.familyId(), now);
                return null;
            }
            token.replace(digest(replacement), now);
            return issue(user, replacement, token.familyId(), token.expiresAt(), now);
        });
    }

    @Override
    public void revokePreviousCookie(String rawToken) {
        if (rawToken == null || rawToken.isBlank())
            return;
        repository.revokeByDigest(digest(rawToken), nowSeconds());
    }

    @Override
    public void logout(String bearerFamily) {
        // A stale cookie may belong to a different device than the bearer.
        repository.revokeFamily(bearerFamily, nowSeconds());
    }

    private TokenResult createTokens(String userId) {
        User user = repository.findUser(userId);
        if (user == null) {
            throw new DomainException(
                Kind.INTERNAL,
                "user_missing",
                "Không thể tạo phiên đăng nhập."
            );
        }
        long now = nowSeconds();
        return issue(
            user,
            randomToken(),
            UUID.randomUUID().toString(),
            now + refreshTtlSeconds,
            now
        );
    }

    private TokenResult issue(User user, String refresh, String family, long expiresAt, long now) {
        String csrf = randomToken();
        repository.insertRefreshToken(digest(refresh), family, user.id(), expiresAt);
        return new TokenResult(
            user,
            tokenProvider.issue(user.id(), csrf, family, Instant.ofEpochSecond(now)),
            refresh,
            csrf,
            family,
            expiresAt
        );
    }

    private static DomainException invalidCredentials() {
        return new DomainException(
            Kind.UNAUTHORIZED,
            "invalid_credentials",
            "Email hoặc mật khẩu chưa đúng."
        );
    }

    private static String randomToken() {
        byte[] value = new byte[32];
        RANDOM.nextBytes(value);
        return BASE64.encodeToString(value);
    }

    private static String digest(String token) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))
            );
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static long nowSeconds() {
        return System.currentTimeMillis() / 1000;
    }

}
