package studywell.bootstrap;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import studywell.shared.exception.ApiException;
import studywell.shared.exception.DomainException;

@RestControllerAdvice
public class GlobalErrorHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalErrorHandler.class);

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Map<String, String>> apiError(ApiException error) {
        return error(error.status(), error.code(), error.getMessage());
    }

    @ExceptionHandler(DomainException.class)
    ResponseEntity<Map<String, String>> domainError(DomainException error) {
        HttpStatus status = switch (error.kind()) {
            case INVALID -> HttpStatus.BAD_REQUEST;
            case CONFLICT -> HttpStatus.CONFLICT;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case UNSUPPORTED -> HttpStatus.UNSUPPORTED_MEDIA_TYPE;
            case TOO_LARGE -> HttpStatus.CONTENT_TOO_LARGE;
            case UNAUTHORIZED -> HttpStatus.UNAUTHORIZED;
            case INTERNAL -> HttpStatus.INTERNAL_SERVER_ERROR;
            case FORBIDDEN -> HttpStatus.FORBIDDEN;
        };
        return error(status, error.code(), error.getMessage());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, String>> invalidJson() {
        return error(HttpStatus.BAD_REQUEST, "invalid_json", "Nội dung request không hợp lệ.");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> oversizedUpload() {
        return error(
            HttpStatus.CONTENT_TOO_LARGE,
            "request_too_large",
            "Request vượt giới hạn dung lượng."
        );
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Map<String, String>> other(Exception exception) {
        if (exception instanceof ErrorResponse response
            && response.getStatusCode().is4xxClientError()) {
            var body = switch (response.getStatusCode().value()) {
                case 404 -> Map.of("code", "not_found", "error", "Không tìm thấy đường dẫn.");
                case 405 -> Map.of(
                    "code",
                    "method_not_allowed",
                    "error",
                    "Phương thức HTTP không được hỗ trợ."
                );
                case 415 -> Map.of(
                    "code",
                    "unsupported_media_type",
                    "error",
                    "Định dạng nội dung không được hỗ trợ."
                );
                default -> Map.of("code", "invalid_request", "error", "Yêu cầu không hợp lệ.");
            };
            return ResponseEntity.status(response.getStatusCode()).headers(response.getHeaders())
                .body(body);
        }
        log.error("request failed: {}", exception.getClass().getSimpleName());
        return error(
            HttpStatus.INTERNAL_SERVER_ERROR,
            "internal_error",
            "Đã xảy ra lỗi. Vui lòng thử lại sau."
        );
    }

    private ResponseEntity<Map<String, String>> error(
        HttpStatus status,
        String code,
        String message
    ) {
        return ResponseEntity.status(status).body(Map.of("error", message, "code", code));
    }
}
