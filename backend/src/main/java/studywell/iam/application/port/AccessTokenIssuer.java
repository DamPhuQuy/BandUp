package studywell.iam.application.port;

import java.time.Instant;

public interface AccessTokenIssuer {
    String issue(String subject, String csrf, String familyId, Instant issuedAt);
}
