package studywell.iam.infrastructure.security;

import java.security.Principal;

public record AccessPrincipal(String subject, String csrf, String familyId) implements Principal {
    @Override
    public String getName() {
        return subject;
    }
}
