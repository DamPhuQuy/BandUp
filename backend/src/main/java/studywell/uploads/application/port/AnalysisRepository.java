package studywell.uploads.application.port;

import java.util.List;
import java.util.Optional;

import studywell.uploads.domain.model.Upload;

public interface AnalysisRepository {
    record Job(String id, String attemptId) {
    }

    Optional<Upload> lockAttempt(String id, String attemptId);

    Optional<Upload> findClaimed(String id, String attemptId, long leaseUntil);

    Optional<Upload> lockClaimed(String id, String attemptId, long leaseUntil);

    List<Job> findRecoverable(boolean includeFreshQueued, String staleBefore, long now);
}
