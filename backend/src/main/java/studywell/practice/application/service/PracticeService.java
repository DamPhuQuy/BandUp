package studywell.practice.application.service;

import static studywell.shared.model.QuestionMetadata.SKILLS;
import static studywell.shared.model.QuestionMetadata.TASK_TYPES;

import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.Started;
import studywell.practice.application.dto.PracticeView.Submission;
import studywell.practice.application.port.PracticeRepository;
import studywell.practice.application.usecase.PracticeUseCase;
import studywell.shared.exception.DomainException;
import studywell.shared.exception.DomainException.Kind;

@Service
public class PracticeService implements PracticeUseCase {
    private static final java.util.regex.Pattern UUID_PATTERN = java.util.regex.Pattern.compile(
        "^[0-9a-fA-F-]{36}$"
    );

    private final PracticeRepository repository;
    private final TransactionTemplate transactions;

    private final int historyLimit;

    public PracticeService(
        PracticeRepository repository,
        TransactionTemplate transactions,
        @Value("${studywell.history-limit}")
        int historyLimit
    ) {
        if (historyLimit <= 0)
            throw new IllegalArgumentException("HISTORY_LIMIT must be positive");
        this.historyLimit = historyLimit;
        this.repository = repository;
        this.transactions = transactions;
    }

    @Override
    public Options options(String userId) {
        return repository.options(userId);
    }

    @Override
    public Started start(
        String userId,
        String uploadId,
        String skill,
        String taskType
    ) {
        if (uploadId == null || skill == null || taskType == null ||
            !UUID_PATTERN.matcher(uploadId).matches() ||
            !SKILLS.contains(skill) ||
            !TASK_TYPES.contains(taskType)) {
            throw new DomainException(
                Kind.INVALID,
                "invalid_practice_filter",
                "Chọn lại đề, skill và dạng câu hỏi."
            );
        }
        return transactions.execute(status -> {
            List<String> items = repository.approvedItems(userId, uploadId, skill, taskType);
            if (items.isEmpty())
                throw noQuestions();
            String sessionId = UUID.randomUUID().toString();
            repository.create(sessionId, userId, uploadId, skill, taskType, items);
            return new Started(sessionId, items.size());
        });
    }

    @Override
    public PracticeView get(String userId, String sessionId) {
        if (!UUID_PATTERN.matcher(sessionId).matches())
            throw sessionNotFound();
        return repository.find(userId, sessionId).orElseThrow(PracticeService::sessionNotFound);
    }

    @Override
    public Submission submit(
        String userId,
        String sessionId,
        String itemId,
        String answer
    ) {
        if (!UUID_PATTERN.matcher(sessionId).matches() || itemId == null
            || !UUID_PATTERN.matcher(itemId).matches()) {
            throw new DomainException(
                Kind.INVALID,
                "invalid_answer_request",
                "Tải lại phiên luyện rồi thử lại."
            );
        }
        if (answer == null || answer.replace(",", "").isBlank()) {
            throw new DomainException(
                Kind.INVALID,
                "empty_answer",
                "Chọn hoặc nhập câu trả lời trước khi gửi."
            );
        }
        return transactions.execute(status -> {
            int index = repository.lockCurrentIndex(userId, sessionId)
                .orElseThrow(PracticeService::unavailable);
            var question = repository.question(sessionId, index);
            if (question.isEmpty()) {
                repository.advance(sessionId, index, true);
                return new Submission(get(userId, sessionId), notice(null, null));
            }
            var item = question.get();
            if (!item.id().equals(itemId))
                throw unavailable();
            Integer correct = item.grade(answer);
            repository.recordAttempt(
                sessionId,
                itemId,
                answer.substring(0, Math.min(500, answer.length())),
                correct
            );
            repository.advance(sessionId, index + 1, index + 1 >= repository.size(sessionId));
            return new Submission(get(userId, sessionId), notice(correct, item.answerText()));
        });
    }

    private static String notice(Integer correct, String answerText) {
        if (correct == null)
            return "Đã lưu câu trả lời. File không có đáp án để tự chấm câu này.";
        if (correct == 1)
            return "Chính xác. Câu trả lời đã được lưu.";
        return "Chưa đúng. Đáp án trong tài liệu: " + answerText + ".";
    }

    @Override
    public History history(String userId) {
        return repository.history(userId, historyLimit);
    }

    private static DomainException noQuestions() {
        return new DomainException(
            Kind.CONFLICT,
            "no_matching_questions",
            "Không có câu đã duyệt khớp lựa chọn này."
        );
    }

    private static DomainException sessionNotFound() {
        return new DomainException(
            Kind.NOT_FOUND,
            "session_not_found",
            "Phiên luyện không tồn tại hoặc không thuộc tài khoản của bạn."
        );
    }

    private static DomainException unavailable() {
        return new DomainException(
            Kind.CONFLICT,
            "session_not_available",
            "Phiên luyện không tồn tại hoặc đã hoàn thành."
        );
    }

}
