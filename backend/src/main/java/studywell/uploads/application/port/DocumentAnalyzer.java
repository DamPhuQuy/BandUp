package studywell.uploads.application.port;

import java.util.Map;

public interface DocumentAnalyzer {
    Map<String, Object> analyze(byte[] bytes, String filename, String mediaType);
}
