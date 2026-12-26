package studywell.practice.application.service;

import static studywell.shared.model.QuestionMetadata.MAX_QUESTIONS;
import static studywell.shared.model.QuestionMetadata.SKILLS;
import static studywell.shared.model.QuestionMetadata.TASK_TYPES;

import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.StartRequest;
import studywell.practice.application.dto.PracticeView.Started;
import studywell.practice.application.dto.PracticeView.Submission;
import studywell.practice.application.port.PracticeRepository;
import studywell.practice.application.usecase.PracticeUseCase;
import studywell.shared.exception.DomainException;
import studywell.shared.exception.DomainException.Kind;

@Service
public class PracticeService implements PracticeUseCase {
    private static final java.util.regex.Pattern UUID_PATTERN = java.util.regex.Pattern.compile(
        "(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"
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
    public Started start(String userId, StartRequest request) {
        if (!valid(request)) {
            throw new DomainException(
                Kind.INVALID,
                "invalid_practice_filter",
                "Choose a valid document, custom exam, part, or question type."
            );
        }
        return transactions.execute(status -> {
            var items = repository.approvedItems(userId, request);
            if (items.isEmpty())
                throw noQuestions();
            if (items.size() > MAX_QUESTIONS)
                throw new DomainException(
                    Kind.CONFLICT,
                    "too_many_questions",
                    "A practice session can have up to 2,000 questions."
                );
            if (request.exam_id() != null && items.stream().map(item -> item.stimulusId())
                .distinct().count() != items.getFirst().partCount())
                throw noQuestions();
            String sessionId = UUID.randomUUID().toString();
            repository.create(sessionId, userId, request, items);
            return new Started(sessionId, items.size());
        });
    }

    private static boolean valid(StartRequest request) {
        var ids = Stream.of(request.upload_id(), request.stimulus_id(), request.exam_id())
            .filter(Objects::nonNull).toList();
        if (ids.size() != 1 || !UUID_PATTERN.matcher(ids.getFirst()).matches())
            return false;
        if (request.upload_id() != null && request.scope() == null)
            return request.skill() != null && SKILLS.contains(request.skill())
                && request.task_type() != null && TASK_TYPES.contains(request.task_type());
        return request.skill() == null && request.task_type() == null
            && (request.upload_id() == null
                ? request.scope() == null
                : "all".equals(request.scope()));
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
                "Reload the practice session and try again."
            );
        }
        if (answer == null || answer.replace(",", "").isBlank()) {
            throw new DomainException(
                Kind.INVALID,
                "empty_answer",
                "Select or enter an answer before submitting."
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
            return "Answer saved. The document has no answer key for this question.";
        if (correct == 1)
            return "Correct. Your answer has been saved.";
        return "Incorrect. The document lists “" + answerText + "” as the answer.";
    }

    @Override
    public History history(String userId) {
        return repository.history(userId, historyLimit);
    }

    private static DomainException noQuestions() {
        return new DomainException(
            Kind.CONFLICT,
            "no_matching_questions",
            "No approved questions match your selection."
        );
    }

    private static DomainException sessionNotFound() {
        return new DomainException(
            Kind.NOT_FOUND,
            "session_not_found",
            "We couldn't find this practice session in your account."
        );
    }

    private static DomainException unavailable() {
        return new DomainException(
            Kind.CONFLICT,
            "session_not_available",
            "This practice session is missing or already complete."
        );
    }

}
