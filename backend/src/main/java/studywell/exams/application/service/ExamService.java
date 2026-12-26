package studywell.exams.application.service;

import static studywell.shared.model.QuestionMetadata.MAX_QUESTIONS;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import studywell.exams.application.dto.ExamLibrary;
import studywell.exams.application.dto.ExamLibrary.Entry;
import studywell.exams.application.dto.ExamLibrary.Part;
import studywell.exams.application.port.ExamRepository;
import studywell.exams.application.usecase.ExamUseCase;
import studywell.exams.domain.model.Exam;
import studywell.exams.domain.model.ExamPart;
import studywell.shared.exception.DomainException;
import studywell.shared.exception.DomainException.Kind;

@Service
@RequiredArgsConstructor
public class ExamService implements ExamUseCase {
    private final ExamRepository repository;

    @Override
    @Transactional(readOnly = true)
    public ExamLibrary library(String userId) {
        var available = repository.available(userId);
        var byId = available.stream().collect(Collectors.toMap(Part::id, Function.identity()));
        var links = repository.parts(userId).stream()
            .collect(Collectors.groupingBy(ExamPart::getExamId));
        var exams = repository.exams(userId).stream().map(exam -> {
            var parts = links.getOrDefault(exam.getId(), List.of()).stream()
                .map(link -> byId.get(link.getStimulusId())).filter(Objects::nonNull).toList();
            boolean ready = parts.size() == exam.getPartCount()
                && parts.stream().mapToLong(Part::item_count).sum() <= MAX_QUESTIONS;
            return new Entry(exam.getId(), exam.getTitle(), parts, ready);
        }).toList();
        return new ExamLibrary(available, exams);
    }

    @Override
    @Transactional
    public ExamLibrary.Created create(String userId, String title, List<String> stimulusIds) {
        if (new HashSet<>(stimulusIds).size() != stimulusIds.size()) {
            throw new DomainException(
                Kind.INVALID,
                "duplicate_part",
                "You can select each part only once."
            );
        }
        long count = repository.lockAndCountQuestions(userId, stimulusIds);
        if (count == 0) {
            throw new DomainException(
                Kind.CONFLICT,
                "part_unavailable",
                "A part is no longer available. Check your approved documents."
            );
        }
        if (count > MAX_QUESTIONS) {
            throw new DomainException(
                Kind.INVALID,
                "exam_too_large",
                "A custom exam can have up to 2,000 questions."
            );
        }
        String id = UUID.randomUUID().toString();
        repository.save(
            new Exam(id, userId, title.strip(), stimulusIds.size(), Instant.now().toString()),
            stimulusIds
        );
        return new ExamLibrary.Created(id);
    }

    @Override
    @Transactional
    public void delete(String userId, String examId) {
        if (!repository.delete(userId, examId)) {
            throw new DomainException(Kind.NOT_FOUND, "exam_not_found", "Custom exam not found.");
        }
    }
}
