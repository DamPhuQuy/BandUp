package studywell.practice.infrastructure.persistence;

import static studywell.shared.model.QuestionMetadata.MAX_QUESTIONS;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.Attempt;
import studywell.practice.application.dto.PracticeView.Filter;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.HistoryRow;
import studywell.practice.application.dto.PracticeView.Item;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.Session;
import studywell.practice.application.dto.PracticeView.StartRequest;
import studywell.practice.application.dto.PracticeView.Upload;
import studywell.practice.application.port.PracticeRepository;
import studywell.practice.domain.model.PracticeAttempt;
import studywell.practice.domain.model.PracticeQuestion;
import studywell.practice.domain.model.PracticeSession;
import studywell.practice.domain.model.SessionItem;

@Repository
@RequiredArgsConstructor
public class JpaPracticeRepository implements PracticeRepository {
    private final EntityManager entities;
    private final PracticeSessionRepository sessions;

    @Override
    public Options options(String userId) {
        var uploads = entities.createQuery("""
            select u.id, u.originalName, coalesce(nullif(u.displayTitle,''), u.originalName),
                u.createdAt, count(i.id)
            from Upload u join ExamItem i on i.uploadId = u.id
            where u.userId = :user and u.status = 'complete' and i.reviewStatus = 'approved'
            group by u.id order by u.createdAt desc
            """, Upload.class).setParameter("user", userId).getResultList();
        var filters = entities.createQuery("""
            select distinct u.id, i.skill, i.taskType
            from Upload u join ExamItem i on i.uploadId = u.id
            where u.userId = :user and u.status = 'complete' and i.reviewStatus = 'approved'
            order by i.skill, i.taskType, u.id
            """, Filter.class).setParameter("user", userId).getResultList();
        return new Options(uploads, filters);
    }

    @Override
    public List<ApprovedItem> approvedItems(String userId, StartRequest request) {
        var items = entities
            .createQuery(
                """
                    select i.id, u.id, s.id,
                        case when e.id is not null then e.title
                            when s.id = :stimulus then
                        coalesce(nullif(s.title,''), nullif(u.displayTitle,''), u.originalName)
                        end, e.partCount
                    from Upload u join Stimulus s on s.uploadId = u.id
                    join ItemSet g on g.stimulusId = s.id and g.uploadId = u.id
                    join ExamItem i on i.itemSetId = g.id and i.uploadId = u.id
                    left join ExamPart p on p.stimulusId = s.id and p.examId = :exam
                    left join Exam e on e.id = p.examId and e.userId = :user
                    where u.userId = :user and u.status = 'complete' and i.reviewStatus = 'approved'
                        and (u.id = :upload or s.id = :stimulus or e.id is not null)
                        and (:skill is null or (i.skill = :skill and i.taskType = :task))
                    order by p.position, i.position, i.id
                    """,
                ApprovedItem.class
            )
            .setParameter("user", userId)
            .setParameter("upload", request.upload_id())
            .setParameter("stimulus", request.stimulus_id())
            .setParameter("exam", request.exam_id())
            .setParameter("skill", request.skill())
            .setParameter("task", request.task_type())
            .setMaxResults(MAX_QUESTIONS + 1)
            .getResultList();
        if (items.isEmpty() || items.size() > MAX_QUESTIONS)
            return items;

        // Serialize session creation with source deletion, locking uploads in a stable order.
        var ids = items.stream().map(ApprovedItem::uploadId).distinct().toList();
        var sources = entities.createQuery("""
            from Upload u where u.id in :ids and u.userId = :user and u.status = 'complete'
            order by u.id
            """, Object.class).setParameter("ids", ids).setParameter("user", userId)
            .setLockMode(LockModeType.PESSIMISTIC_READ).getResultList();
        if (sources.size() != ids.size())
            return List.of();
        if (request.exam_id() != null && entities.createQuery("""
            from Exam e where e.id = :id and e.userId = :user
            """, Object.class).setParameter("id", request.exam_id()).setParameter("user", userId)
            .setLockMode(LockModeType.PESSIMISTIC_READ).getResultList().isEmpty())
            return List.of();
        return items;
    }

    @Override
    public void create(
        String sessionId,
        String userId,
        StartRequest request,
        List<ApprovedItem> items
    ) {
        var first = items.getFirst();
        entities.persist(
            new PracticeSession(
                sessionId,
                userId,
                request.exam_id() == null ? first.uploadId() : null,
                request.exam_id(),
                first.scopeTitle(),
                request.skill() == null ? "all" : request.skill(),
                request.task_type() == null ? "all" : request.task_type(),
                nowIso()
            )
        );
        for (int index = 0; index < items.size(); index++) {
            entities.persist(
                new SessionItem(new SessionItem.Key(sessionId, items.get(index).id()), index)
            );
        }
    }

    @Override
    public Optional<PracticeView> find(String userId, String sessionId) {
        var session = entities.createQuery("""
            select s.id, s.userId, s.uploadId, s.skill, s.taskType, s.currentIndex,
                s.status, s.createdAt, s.completedAt,
                coalesce(s.scopeTitle,nullif(u.displayTitle,''),u.originalName)
            from PracticeSession s left join Upload u on u.id = s.uploadId
            where s.id = :id and s.userId = :user
            """, Session.class).setParameter("id", sessionId).setParameter("user", userId)
            .getSingleResultOrNull();
        if (session == null)
            return Optional.empty();
        var items = entities.createQuery("""
            select i.id, i.uploadId, i.itemSetId, i.number, i.position, i.prompt, i.optionsJson,
                i.skill, i.taskType, i.reviewStatus, i.sourceRefJson, si.position,
                st.title, st.content
            from SessionItem si join ExamItem i on i.id = si.key.itemId
            join ItemSet g on g.id = i.itemSetId join Stimulus st on st.id = g.stimulusId
            where si.key.sessionId = :id order by si.position
            """, Item.class).setParameter("id", sessionId).getResultList();
        var attempts = entities.createQuery("""
            select a.id, a.sessionId, a.itemId, a.submittedAnswer, a.isCorrect, a.createdAt
            from PracticeAttempt a where a.sessionId = :id
            """, Attempt.class).setParameter("id", sessionId).getResultList();
        return Optional.of(new PracticeView(session, items, attempts));
    }

    @Override
    public Optional<Integer> lockCurrentIndex(String userId, String sessionId) {
        return sessions.lockActive(userId, sessionId).map(PracticeSession::getCurrentIndex);
    }

    @Override
    public Optional<PracticeQuestion> question(String sessionId, int index) {
        return sessions.question(sessionId, index);
    }

    @Override
    public int size(String sessionId) {
        return sessions.size(sessionId);
    }

    @Override
    public void recordAttempt(String sessionId, String itemId, String answer, Integer correct) {
        entities.persist(
            new PracticeAttempt(
                UUID.randomUUID().toString(),
                sessionId,
                itemId,
                answer,
                correct,
                nowIso()
            )
        );
    }

    @Override
    public void advance(String sessionId, int index, boolean complete) {
        sessions.getReferenceById(sessionId).advance(index, complete ? nowIso() : null);
    }

    @Override
    public History history(String userId, int limit) {
        return new History(
            entities.createQuery("""
                select s.id, s.userId, s.uploadId, s.skill, s.taskType, s.currentIndex,
                    s.status, s.createdAt, s.completedAt,
                    coalesce(s.scopeTitle,nullif(u.displayTitle,''),u.originalName),
                    count(a.id), count(a.id) filter (where a.isCorrect = 1), count(a.isCorrect)
                from PracticeSession s left join Upload u on u.id = s.uploadId
                left join PracticeAttempt a on a.sessionId = s.id where s.userId = :user
                group by s.id, u.displayTitle, u.originalName order by s.createdAt desc
                """, HistoryRow.class).setParameter("user", userId).setMaxResults(limit)
                .getResultList()
        );
    }

    private static String nowIso() {
        return OffsetDateTime.now(ZoneOffset.UTC).withNano(0).toString().replace("Z", "+00:00");
    }
}
