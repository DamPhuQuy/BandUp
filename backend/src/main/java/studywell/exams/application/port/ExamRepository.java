package studywell.exams.application.port;

import java.util.List;

import studywell.exams.application.dto.ExamLibrary.Part;
import studywell.exams.domain.model.Exam;
import studywell.exams.domain.model.ExamPart;

public interface ExamRepository {
    List<Part> available(String userId);
    List<Exam> exams(String userId);
    List<ExamPart> parts(String userId);
    long lockAndCountQuestions(String userId, List<String> stimulusIds);
    void save(Exam exam, List<String> stimulusIds);
    boolean delete(String userId, String id);
}
