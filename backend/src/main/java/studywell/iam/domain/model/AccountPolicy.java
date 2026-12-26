package studywell.iam.domain.model;

import java.util.Locale;

import studywell.shared.exception.DomainException;
import studywell.shared.exception.DomainException.Kind;

public final class AccountPolicy {
    private AccountPolicy() {
    }

    public static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    public static String registrationName(String email, String name, String password) {
        String displayName = name == null ? "" : name.trim();
        if (displayName.length() > 60)
            displayName = displayName.substring(0, 60);
        if (!validEmail(email) || displayName.isBlank() || password == null ||
            password.length() < 10 || password.length() > 128) {
            throw new DomainException(
                Kind.INVALID,
                "invalid_registration",
                "Enter a valid email address, a display name, " +
                    "and a password with 10 to 128 characters."
            );
        }
        return displayName;
    }

    public static boolean validEmail(String email) {
        if (email.length() > 254)
            return false;
        String[] parts = email.split("@", -1);
        return parts.length == 2 && !parts[0].isEmpty() && parts[1].contains(".") &&
            !email.chars().anyMatch(Character::isWhitespace);
    }
}
