package studywell.iam.domain.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

import studywell.shared.exception.DomainException;

class AccountPolicyTest {
    @Test
    void normalizesEmailAndLimitsDisplayName() {
        String email = AccountPolicy.normalizeEmail("  User@EXAMPLE.com ");
        assertEquals("user@example.com", email);
        assertEquals(
            "a".repeat(60),
            AccountPolicy.registrationName(email, " " + "a".repeat(61), "p".repeat(10))
        );
    }

    @Test
    void invalidRegistrationPreservesErrorCode() {
        for (String password : new String[]{"p".repeat(9), "p".repeat(129), null}) {
            var error = assertThrows(
                DomainException.class,
                () -> AccountPolicy.registrationName("user@example.com", "User", password)
            );
            assertEquals(DomainException.Kind.INVALID, error.kind());
            assertEquals("invalid_registration", error.code());
        }
    }
}
