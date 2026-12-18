package studywell.uploads.application.port;

public interface AnalysisQueue {
    void enqueue(String uploadId, String attemptId);
}
