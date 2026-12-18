package studywell.uploads.domain.model;

import java.time.Instant;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "uploads")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Upload {
    @Id
    private String id;
    private String userId;
    private String originalName;
    private String displayTitle;
    private String storedPath;
    private String mediaType;
    private long sizeBytes;
    private String sha256;
    private String status;
    private String analysisMethod;
    private String analysisVersion;
    private int previewPending;
    private String errorCode;
    private String analysisAttemptId;
    private Long analysisLeaseUntil;
    private String createdAt;
    private String updatedAt;

    public Upload(
        String id,
        String userId,
        String originalName,
        String displayTitle,
        String storedPath,
        String mediaType,
        long sizeBytes,
        String sha256,
        String attemptId
    ) {
        this.id = id;
        this.userId = userId;
        this.originalName = originalName;
        this.displayTitle = displayTitle;
        this.storedPath = storedPath;
        this.mediaType = mediaType;
        this.sizeBytes = sizeBytes;
        this.sha256 = sha256;
        analysisAttemptId = attemptId;
        analysisVersion = "";
        transition("queued");
        createdAt = updatedAt;
    }

    public boolean requeue(String attemptId, boolean previewRetry) {
        if (previewRetry
            ? !status.equals("needs_review") || previewPending != 1
            : !status.equals("failed"))
            return false;
        analysisMethod = null;
        analysisVersion = "";
        previewPending = 0;
        analysisAttemptId = attemptId;
        errorCode = null;
        release();
        return true;
    }

    public boolean claim(long leaseUntil, long now) {
        if (!status.equals("queued") && !(status.equals("processing") &&
            (analysisLeaseUntil == null || analysisLeaseUntil <= now)))
            return false;
        analysisLeaseUntil = leaseUntil;
        transition("processing");
        return true;
    }

    public void release() {
        analysisLeaseUntil = null;
        transition("queued");
    }

    public void fail(String code) {
        if (!status.equals("queued") && !status.equals("processing"))
            return;
        previewPending = 0;
        errorCode = code;
        analysisLeaseUntil = null;
        transition("failed");
    }

    public void ready(String method, boolean pending) {
        analysisMethod = method;
        analysisVersion = ExamExtraction.VERSION;
        previewPending = pending ? 1 : 0;
        errorCode = null;
        analysisLeaseUntil = null;
        transition("needs_review");
    }

    public void reviewed(boolean complete) {
        transition(complete ? "complete" : "needs_review");
    }

    private void transition(String status) {
        this.status = status;
        updatedAt = Instant.now().toString();
    }
}
