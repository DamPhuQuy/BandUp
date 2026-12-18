package studywell.uploads.application.usecase;

import java.io.IOException;
import java.util.List;

import studywell.uploads.application.port.AnalysisRepository.Job;

public interface AnalyzeUploadUseCase {
    Long claim(String uploadId, String attemptId);

    void analyzeAndSavePreview(
        String uploadId,
        String attemptId,
        long leaseUntil
    ) throws IOException;

    boolean releaseForRetry(String uploadId, String attemptId, long leaseUntil);

    void markFailed(String uploadId, String attemptId, long leaseUntil, String code);

    void markFailedStuck(String uploadId, String attemptId, String code);

    List<Job> findRecoverable(boolean includeFreshQueued);
}
