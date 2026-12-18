package studywell.uploads.infrastructure.web;

import java.io.IOException;
import java.security.Principal;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonSetter;
import com.fasterxml.jackson.annotation.Nulls;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.MultipartFile;

import studywell.uploads.application.dto.ReviewItem;
import studywell.uploads.application.dto.UploadSource;
import studywell.uploads.application.usecase.UploadUseCase;
import studywell.uploads.domain.exception.UploadErrors;

@SecurityRequirement(name = "bearer")
@RestController
@RequestMapping("/api")
public class UploadController {

    public static final class ConfirmRequest {
        public Object confirmed;
        @JsonSetter(nulls = Nulls.FAIL)
        public List<?> parts;
    }
    public record ReviewRequest(
        String action,
        String number,
        String prompt,
        String options,
        String answer,
        String skill,
        @JsonProperty("task_type")
        String taskType
    ) {
    }

    private final UploadUseCase uploads;

    public UploadController(UploadUseCase uploads) {
        this.uploads = uploads;
    }

    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<Map<String, String>> invalidMultipart() {
        return ResponseEntity.badRequest().body(
            Map.of("error", "Không đọc được dữ liệu biểu mẫu.", "code", "invalid_multipart")
        );
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, String>> oversizedMultipart() {
        return ResponseEntity.status(413).body(
            Map.of("error", "Request vượt giới hạn dung lượng.", "code", "request_too_large")
        );
    }

    @GetMapping("/uploads")
    public Map<String, Object> list(Principal principal) {
        return Map.of("uploads", uploads.list(principal.getName()));
    }

    @PostMapping(value = "/uploads", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, String>> create(
        Principal principal,
        @RequestParam(value = "file", required = false)
        MultipartFile file,
        @RequestParam(value = "title", defaultValue = "")
        String title,
        @RequestParam(value = "allow_ai_processing", defaultValue = "")
        String consent
    ) throws IOException {
        if (file == null)
            throw UploadErrors.badRequest(
                "upload_file_required",
                "Chọn một file PDF, DOCX, PNG hoặc JPEG."
            );
        return ResponseEntity.status(201).body(
            uploads.create(
                principal.getName(),
                file.getOriginalFilename(),
                file.getBytes(),
                title,
                "yes".equals(consent)
            )
        );
    }

    @GetMapping("/uploads/{id}/source")
    public ResponseEntity<byte[]> source(
        Principal principal,
        @PathVariable
        String id
    ) throws IOException {
        UploadSource source = uploads.source(principal.getName(), id);
        String filename = java.net.URLEncoder.encode(
            source.filename(),
            java.nio.charset.StandardCharsets.UTF_8
        )
            .replace("+", "%20")
            .replace("'", "%27");
        return ResponseEntity.ok()
            .contentType(MediaType.APPLICATION_OCTET_STREAM)
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + filename)
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .contentLength(source.bytes().length)
            .body(source.bytes());
    }

    @DeleteMapping("/uploads/{id}")
    public Map<String, Boolean> delete(
        Principal principal,
        @PathVariable
        String id
    ) throws IOException {
        uploads.delete(principal.getName(), id);
        return Map.of("ok", true);
    }

    @GetMapping("/uploads/{id}")
    public Map<String, Object> detail(
        Principal principal,
        @PathVariable
        String id
    ) throws IOException {
        return uploads.detail(principal.getName(), id);
    }

    @PostMapping("/uploads/{id}/confirm")
    public Map<String, Boolean> confirm(
        Principal principal,
        @PathVariable
        String id,
        @RequestBody
        ConfirmRequest body
    ) throws IOException {
        uploads.confirmPreview(
            principal.getName(),
            id,
            Boolean.TRUE.equals(body.confirmed),
            body.parts
        );
        return Map.of("ok", true);
    }

    @PostMapping("/uploads/{id}/retry")
    public Map<String, Boolean> retry(
        Principal principal,
        @PathVariable
        String id
    ) throws IOException {
        uploads.retry(principal.getName(), id, false);
        return Map.of("ok", true);
    }

    @PostMapping("/uploads/{id}/retry-preview")
    public Map<String, Boolean> retryPreview(
        Principal principal,
        @PathVariable
        String id
    ) throws IOException {
        uploads.retry(principal.getName(), id, true);
        return Map.of("ok", true);
    }

    @PostMapping("/uploads/{id}/approve-bulk")
    public Map<String, Object> approveBulk(
        Principal principal,
        @PathVariable
        String id
    ) {
        return uploads.bulkApprove(principal.getName(), id);
    }

    @PostMapping("/uploads/{id}/items")
    public Map<String, Boolean> addManual(
        Principal principal,
        @PathVariable
        String id
    ) {
        uploads.addManualItem(principal.getName(), id);
        return Map.of("ok", true);
    }

    @PostMapping("/items/{id}/review")
    public Map<String, String> review(
        Principal principal,
        @PathVariable
        String id,
        @RequestBody
        ReviewRequest body
    ) {
        return uploads.reviewItem(
            principal.getName(),
            id,
            new ReviewItem(
                body.action(),
                body.number(),
                body.prompt(),
                body.options(),
                body.answer(),
                body.skill(),
                body.taskType()
            )
        );
    }
}
