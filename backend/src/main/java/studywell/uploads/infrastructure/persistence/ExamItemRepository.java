package studywell.uploads.infrastructure.persistence;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import studywell.uploads.domain.model.ExamItem;

interface ExamItemRepository extends JpaRepository<ExamItem, String> {
    List<ExamItem> findByUploadIdAndReviewStatusOrderByPosition(String uploadId, String status);

    @Query("""
        select count(i) > 0 and count(i) = count(i) filter (where i.reviewStatus = 'approved')
        from ExamItem i where i.uploadId = :uploadId
        """)
    boolean allApproved(String uploadId);

    @Query("select i.number from ExamItem i where i.uploadId = :uploadId")
    List<String> numbers(String uploadId);

    @Query("select coalesce(max(i.position), -1) + 1 from ExamItem i where i.uploadId = :uploadId")
    int nextPosition(String uploadId);
}
