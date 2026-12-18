package studywell.iam.infrastructure.persistence;

import java.util.function.Function;

import jakarta.persistence.EntityManager;

import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

import studywell.iam.application.dto.User;
import studywell.iam.application.port.IamRepository;
import studywell.iam.domain.model.RefreshToken;
import studywell.iam.domain.model.UserAccount;
import studywell.shared.exception.DomainException;
import studywell.shared.exception.DomainException.Kind;

@Repository
@RequiredArgsConstructor
public class JpaIamRepository implements IamRepository {
    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final UserMapper mapper;
    private final EntityManager entities;
    private final TransactionTemplate transactions;

    @Override
    public void insertUser(String userId, String email, String displayName, String passwordHash) {
        try {
            entities.persist(new UserAccount(userId, email, displayName, passwordHash, nowIso()));
            users.flush();
        } catch (DataIntegrityViolationException exception) {
            throw new DomainException(
                Kind.CONFLICT,
                "email_unavailable",
                "Không thể tạo tài khoản bằng thông tin này. Hãy kiểm tra email."
            );
        }
    }

    @Override
    public Account findAccount(String email) {
        return users.findByEmail(email);
    }

    @Override
    public User findActiveUser(String userId, String familyId, long now) {
        return mapper.toUser(users.findActive(userId, familyId, now));
    }

    @Override
    public User findUser(String userId) {
        return users.findById(userId).map(mapper::toUser).orElse(null);
    }

    @Override
    public <T> T withLockedRefreshToken(String digest, Function<RefreshToken, T> rotate) {
        for (int attempt = 0;; attempt++) {
            try {
                return transactions.execute(status -> {
                    var stored = tokens.findByTokenHash(digest);
                    return stored == null ? null : rotate.apply(stored);
                });
            } catch (DataAccessException exception) {
                if (attempt >= 2 || !isTransientConcurrencyFailure(exception))
                    throw exception;
                try {
                    Thread.sleep(20L * (attempt + 1));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw exception;
                }
            }
        }
    }

    @Override
    public void insertRefreshToken(String digest, String familyId, String userId, long expiresAt) {
        entities.persist(new RefreshToken(digest, familyId, userId, expiresAt, nowIso()));
    }

    @Override
    public void revokeByDigest(String digest, long now) {
        tokens.revokeByDigest(digest, now);
    }

    @Override
    public void revokeFamily(String familyId, long now) {
        tokens.revokeFamily(familyId, now);
    }

    private static String nowIso() {
        return java.time.OffsetDateTime.now(java.time.ZoneOffset.UTC)
            .withNano(0)
            .toString()
            .replace("Z", "+00:00");
    }

    private static boolean isTransientConcurrencyFailure(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof java.sql.SQLException sql) {
                String state = sql.getSQLState();
                if ("40001".equals(state) || "40P01".equals(state))
                    return true;
            }
        }
        return false;
    }

}
