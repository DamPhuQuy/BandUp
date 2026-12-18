package studywell.iam.application.usecase;

import studywell.iam.application.dto.TokenResult;
import studywell.iam.application.dto.User;

public interface IamUseCase {
    TokenResult register(String email, String name, String password);
    TokenResult login(String email, String password);
    User findActiveUser(String userId, String familyId);
    User user(String userId);
    TokenResult refresh(String rawToken);
    void revokePreviousCookie(String rawToken);
    void logout(String familyId);
}
