package studywell.uploads.application.usecase;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import studywell.uploads.application.dto.ReviewItem;
import studywell.uploads.application.dto.UploadSource;
import studywell.uploads.application.dto.UploadView;

public interface UploadUseCase {
    List<UploadView> list(String userId);

    Map<String, String> create(
        String userId,
        String filename,
        byte[] bytes,
        String title,
        boolean consent
    ) throws IOException;

    UploadSource source(String userId, String uploadId) throws IOException;

    void delete(String userId, String uploadId) throws IOException;

    Map<String, Object> detail(String userId, String uploadId) throws IOException;

    void confirmPreview(
        String userId,
        String uploadId,
        boolean confirmed,
        List<?> parts
    ) throws IOException;

    void retry(String userId, String uploadId, boolean previewRetry) throws IOException;

    Map<String, Object> bulkApprove(String userId, String uploadId);

    void addManualItem(String userId, String uploadId);

    Map<String, String> reviewItem(String userId, String itemId, ReviewItem body);
}
