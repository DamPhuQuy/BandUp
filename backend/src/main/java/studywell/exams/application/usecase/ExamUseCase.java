package studywell.exams.application.usecase;

import java.util.List;

import studywell.exams.application.dto.ExamLibrary;

public interface ExamUseCase {
    ExamLibrary library(String userId);
    ExamLibrary.Created create(String userId, String title, List<String> stimulusIds);
    void delete(String userId, String examId);
}
