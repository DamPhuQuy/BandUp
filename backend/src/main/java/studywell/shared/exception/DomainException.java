package studywell.shared.exception;

public final class DomainException extends RuntimeException {
    public enum Kind {
        INVALID,
        CONFLICT,
        NOT_FOUND,
        UNSUPPORTED,
        TOO_LARGE,
        UNAUTHORIZED,
        INTERNAL,
        FORBIDDEN
    }

    private final Kind kind;
    private final String code;

    public DomainException(Kind kind, String code, String message) {
        super(message);
        this.kind = kind;
        this.code = code;
    }

    public Kind kind() {
        return kind;
    }

    public String code() {
        return code;
    }
}
