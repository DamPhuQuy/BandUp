package studywell.uploads.infrastructure.persistence;

import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

import studywell.uploads.application.port.AnalysisRepository;
import studywell.uploads.domain.model.Upload;

interface UploadJpaRepository extends JpaRepository<Upload, String>, AnalysisRepository {
    Optional<Upload> findByIdAndUserId(String id, String userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from Upload u where u.id = :id and u.userId = :userId")
    Optional<Upload> lockOwned(String id, String userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        select u from Upload u where u.userId = :userId
            and u.id = (select i.uploadId from ExamItem i where i.id = :itemId)
        """)
    Optional<Upload> lockForItem(String userId, String itemId);

    @Transactional
    @Modifying
    @Query("delete from Upload u where u.id = :id and u.userId = :userId")
    void deleteOwned(String id, String userId);

    @Modifying
    @Query("delete from Stimulus s where s.uploadId = :id")
    void clearStimuli(String id);

    @Override
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from Upload u where u.id = :id and u.analysisAttemptId = :attemptId")
    Optional<Upload> lockAttempt(String id, String attemptId);

    String CLAIMED = """
        select u from Upload u where u.id = :id and u.analysisAttemptId = :attemptId
            and u.analysisLeaseUntil = :leaseUntil and u.status = 'processing'
        """;

    @Override
    @Query(CLAIMED)
    Optional<Upload> findClaimed(String id, String attemptId, long leaseUntil);

    @Override
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(CLAIMED)
    Optional<Upload> lockClaimed(String id, String attemptId, long leaseUntil);

    @Override
    @Query("""
        select u.id, u.analysisAttemptId from Upload u
        where (u.status = 'queued' and (:includeFreshQueued = true or u.updatedAt <= :staleBefore))
            or (u.status = 'processing' and coalesce(u.analysisLeaseUntil, 0) <= :now)
        """)
    List<Job> findRecoverable(boolean includeFreshQueued, String staleBefore, long now);
}
