package studywell.practice.application.usecase;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.StartRequest;
import studywell.practice.application.dto.PracticeView.Started;
import studywell.practice.application.dto.PracticeView.Submission;

public interface PracticeUseCase {
    Options options(String userId);
    Started start(String userId, StartRequest request);

    default Started start(String userId, String uploadId, String skill, String taskType) {
        return start(userId, new StartRequest(uploadId, skill, taskType, null, null, null));
    }
    PracticeView get(String userId, String sessionId);
    Submission submit(String userId, String sessionId, String itemId, String answer);
    History history(String userId);
}
