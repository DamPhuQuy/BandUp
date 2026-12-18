package studywell.practice.application.usecase;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.Started;
import studywell.practice.application.dto.PracticeView.Submission;

public interface PracticeUseCase {
    Options options(String userId);
    Started start(String userId, String uploadId, String skill, String taskType);
    PracticeView get(String userId, String sessionId);
    Submission submit(String userId, String sessionId, String itemId, String answer);
    History history(String userId);
}
