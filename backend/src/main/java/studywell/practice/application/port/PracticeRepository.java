package studywell.practice.application.port;

import java.util.List;
import java.util.Optional;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.domain.model.PracticeQuestion;

public interface PracticeRepository {
    Options options(String userId);
    List<String> approvedItems(String userId, String uploadId, String skill, String taskType);
    void create(
        String sessionId,
        String userId,
        String uploadId,
        String skill,
        String taskType,
        List<String> items
    );
    Optional<PracticeView> find(String userId, String sessionId);
    Optional<Integer> lockCurrentIndex(String userId, String sessionId);
    Optional<PracticeQuestion> question(String sessionId, int index);
    int size(String sessionId);
    void recordAttempt(String sessionId, String itemId, String answer, Integer correct);
    void advance(String sessionId, int index, boolean complete);
    History history(String userId, int limit);
}
