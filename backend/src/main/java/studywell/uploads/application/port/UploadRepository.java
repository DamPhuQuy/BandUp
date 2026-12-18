package studywell.uploads.application.port;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import studywell.uploads.application.dto.UploadView;
import studywell.uploads.domain.model.ExamItem;
import studywell.uploads.domain.model.ItemReview;
import studywell.uploads.domain.model.Upload;

public interface UploadRepository {
    List<UploadView> list(String userId);

    void insert(Upload upload);

    Optional<Upload> findOwned(String userId, String id);

    Optional<Upload> lockOwned(String userId, String id);

    void delete(String userId, String uploadId);

    List<UploadView.Stimulus> stimuli(String uploadId);

    List<UploadView.ItemSet> itemSets(String uploadId);

    List<UploadView.Item> items(String uploadId);

    void materialize(Upload upload, Map<String, Object> preview);

    boolean requeue(String userId, String uploadId, String attemptId, boolean previewRetry);

    List<ExamItem> pendingItems(String uploadId);

    void addManualItem(Upload upload);

    Optional<ExamItem> findOwnedItem(String userId, String itemId);

    void saveReview(ExamItem item, ItemReview review);

    void updateStatus(String uploadId);
}
