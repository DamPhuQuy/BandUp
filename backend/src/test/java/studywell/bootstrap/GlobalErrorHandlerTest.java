package studywell.bootstrap;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Map;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import studywell.shared.exception.DomainException;

class GlobalErrorHandlerTest {
    @ParameterizedTest
    @CsvSource({
        "INVALID, 400", "CONFLICT, 409", "NOT_FOUND, 404", "UNSUPPORTED, 415",
        "TOO_LARGE, 413", "UNAUTHORIZED, 401", "INTERNAL, 500", "FORBIDDEN, 403"
    })
    void mapsDomainErrorsWithoutChangingTheBody(DomainException.Kind kind, int status) {
        var error = new DomainException(kind, "example", "Message");
        var response = new GlobalErrorHandler().domainError(error);
        assertEquals(status, response.getStatusCode().value());
        assertEquals(Map.of("code", "example", "error", "Message"), response.getBody());
    }
}
