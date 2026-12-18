package studywell.iam.application.port;

import java.util.function.Function;

import studywell.iam.application.dto.User;
import studywell.iam.domain.model.RefreshToken;

public interface IamRepository {
    record Account(String id, String passwordHash) {
    }

    void insertUser(String id, String email, String displayName, String passwordHash);
    Account findAccount(String email);
    User findUser(String userId);
    User findActiveUser(String userId, String familyId, long now);
    void insertRefreshToken(String digest, String familyId, String userId, long expiresAt);
    <T> T withLockedRefreshToken(String digest, Function<RefreshToken, T> rotate);
    void revokeByDigest(String digest, long now);
    void revokeFamily(String familyId, long now);
}
