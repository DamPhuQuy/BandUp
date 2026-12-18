package studywell.uploads.domain.exception;

import studywell.shared.exception.DomainException;

public final class UploadErrors {

    private UploadErrors() {
    }

    public static DomainException badRequest(String code, String message) {
        return new DomainException(DomainException.Kind.INVALID, code, message);
    }

    public static DomainException conflict(String code, String message) {
        return new DomainException(DomainException.Kind.CONFLICT, code, message);
    }

    public static DomainException notFound(String code, String message) {
        return new DomainException(DomainException.Kind.NOT_FOUND, code, message);
    }

    public static DomainException unsupported(String message) {
        return new DomainException(DomainException.Kind.UNSUPPORTED, "unsupported_upload", message);
    }
}
