package studywell.practice.application.port;

import java.util.List;
import java.util.Optional;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.StartRequest;
import studywell.practice.domain.model.PracticeQuestion;

public interface PracticeRepository {
    Options options(String userId);
    record ApprovedItem(
        String id,
        String uploadId,
        String stimulusId,
        String scopeTitle,
        Integer partCount
    ) {
    }
    List<ApprovedItem> approvedItems(String userId, StartRequest request);
    void create(String sessionId, String userId, StartRequest request, List<ApprovedItem> items);
    Optional<PracticeView> find(String userId, String sessionId);
    Optional<Integer> lockCurrentIndex(String userId, String sessionId);
    Optional<PracticeQuestion> question(String sessionId, int index);
    int size(String sessionId);
    void recordAttempt(String sessionId, String itemId, String answer, Integer correct);
    void advance(String sessionId, int index, boolean complete);
    History history(String userId, int limit);
}
