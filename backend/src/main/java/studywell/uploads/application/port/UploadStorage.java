package studywell.uploads.application.port;

import java.io.IOException;

public interface UploadStorage {
    String save(
        String userId,
        String uploadId,
        String extension,
        byte[] bytes
    ) throws IOException;

    byte[] read(String storedPath) throws IOException;

    void remove(String storedPath) throws IOException;

    void writePreview(String userId, String uploadId, byte[] bytes) throws IOException;

    byte[] readPreview(String userId, String uploadId) throws IOException;

    void deletePreview(String userId, String uploadId) throws IOException;
}
