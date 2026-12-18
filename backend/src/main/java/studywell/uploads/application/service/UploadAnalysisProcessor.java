package studywell.uploads.application.service;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import studywell.uploads.application.port.AnalysisRepository;
import studywell.uploads.application.port.AnalysisRepository.Job;
import studywell.uploads.application.port.DocumentAnalyzer;
import studywell.uploads.application.port.UploadStorage;
import studywell.uploads.application.usecase.AnalyzeUploadUseCase;
import studywell.uploads.domain.exception.PermanentFailureException;
import studywell.uploads.domain.model.ExamExtraction;

@Component
public class UploadAnalysisProcessor implements AnalyzeUploadUseCase {

    private final long leaseSeconds;
    private final long staleSeconds;

    private final AnalysisRepository repository;
    private final UploadStorage files;
    private final DocumentAnalyzer analyzer;
    private final ObjectMapper json;
    private final TransactionTemplate transactions;

    public UploadAnalysisProcessor(
        AnalysisRepository repository,
        UploadStorage files,
        DocumentAnalyzer analyzer,
        ObjectMapper json,
        TransactionTemplate transactions,
        @Value("${studywell.job-lease-sec}")
        long leaseSeconds,
        @Value("${studywell.job-stale-sec}")
        long staleSeconds
    ) {
        if (leaseSeconds <= 0 || staleSeconds <= 0)
            throw new IllegalArgumentException(
                "Upload recovery durations must be positive"
            );
        this.leaseSeconds = leaseSeconds;
        this.staleSeconds = staleSeconds;
        this.repository = repository;
        this.files = files;
        this.analyzer = analyzer;
        this.json = json;
        this.transactions = transactions;
    }

    @Transactional
    public Long claim(String uploadId, String attemptId) {
        long now = Instant.now().getEpochSecond();
        long leaseUntil = now + leaseSeconds;
        return repository.lockAttempt(uploadId, attemptId)
            .filter(upload -> upload.claim(leaseUntil, now))
            .map(upload -> leaseUntil).orElse(null);
    }

    public void analyzeAndSavePreview(
        String uploadId,
        String attemptId,
        long leaseUntil
    ) throws IOException {
        var claimed = repository.findClaimed(uploadId, attemptId, leaseUntil);
        if (claimed.isEmpty())
            return;

        var upload = claimed.get();
        String userId = upload.getUserId();
        byte[] bytes = files.read(upload.getStoredPath());
        if (bytes == null) {
            throw new PermanentFailureException("source_missing", "source file missing");
        }

        Map<String, Object> result = analyzer.analyze(
            bytes,
            upload.getOriginalName(),
            upload.getMediaType()
        );
        Map<String, Object> preview = Map.of(
            "provider",
            result.get("provider"),
            "model",
            result.get("model"),
            "analysis_version",
            ExamExtraction.VERSION,
            "extraction",
            result.get("extraction")
        );
        byte[] serialized = json.writeValueAsBytes(preview);

        transactions.executeWithoutResult(status -> {
            var current = repository.lockClaimed(uploadId, attemptId, leaseUntil);
            if (current.isEmpty())
                return;
            try {
                files.writePreview(userId, uploadId, serialized);
            } catch (IOException ex) {
                throw new UncheckedIOException(ex);
            }
            current.get().ready(result.get("provider") + ":" + result.get("model"), true);
        });
    }

    @Transactional
    public boolean releaseForRetry(String uploadId, String attemptId, long leaseUntil) {
        var current = repository.lockClaimed(uploadId, attemptId, leaseUntil);
        current.ifPresent(upload -> upload.release());
        return current.isPresent();
    }

    @Transactional
    public void markFailed(String uploadId, String attemptId, long leaseUntil, String code) {
        repository.lockClaimed(uploadId, attemptId, leaseUntil)
            .ifPresent(upload -> upload.fail(code));
    }

    @Transactional
    public void markFailedStuck(String uploadId, String attemptId, String code) {
        repository.lockAttempt(uploadId, attemptId).ifPresent(upload -> upload.fail(code));
    }

    public List<Job> findRecoverable(boolean includeFreshQueued) {
        Instant now = Instant.now();
        return repository.findRecoverable(
            includeFreshQueued,
            now.minusSeconds(staleSeconds).toString(),
            now.getEpochSecond()
        );
    }
}
