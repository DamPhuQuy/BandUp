package studywell.uploads.domain.exception;

public final class PermanentFailureException extends RuntimeException {

    private final String code;

    public PermanentFailureException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
