package studywell.exams.infrastructure.persistence;

import java.util.List;
import java.util.UUID;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import studywell.exams.application.dto.ExamLibrary.Part;
import studywell.exams.application.port.ExamRepository;
import studywell.exams.domain.model.Exam;
import studywell.exams.domain.model.ExamPart;

@Repository
@RequiredArgsConstructor
public class JpaExamRepository implements ExamRepository {
    private final EntityManager entities;

    private static final String APPROVED = """
        from Upload u join Stimulus s on s.uploadId = u.id
        join ItemSet g on g.stimulusId = s.id and g.uploadId = u.id
        join ExamItem i on i.itemSetId = g.id and i.uploadId = u.id
        where u.userId = :user and u.status = 'complete' and i.reviewStatus = 'approved'
        """;

    @Override
    public List<Part> available(String userId) {
        return entities.createQuery("""
            select s.id, u.id, coalesce(nullif(trim(s.title), ''), concat('Part ', s.position + 1)),
                coalesce(nullif(u.displayTitle,''), u.originalName), s.position, count(i.id),
                case when min(i.skill) = max(i.skill) then min(i.skill) else 'unknown' end
            """ + APPROVED + """
            group by u.id, s.id order by u.createdAt desc, u.id, s.position
            """, Part.class).setParameter("user", userId).getResultList();
    }

    @Override
    public List<Exam> exams(String userId) {
        return entities.createQuery("""
            from Exam e where e.userId = :user order by e.createdAt desc
            """, Exam.class).setParameter("user", userId).getResultList();
    }

    @Override
    public List<ExamPart> parts(String userId) {
        return entities.createQuery("""
            select p from ExamPart p join Exam e on p.examId = e.id
            where e.userId = :user order by p.examId, p.position
            """, ExamPart.class).setParameter("user", userId).getResultList();
    }

    @Override
    public long lockAndCountQuestions(String userId, List<String> stimulusIds) {
        entities.createQuery("""
            select u from Upload u where u.userId = :user and u.id in
                (select s.uploadId from Stimulus s where s.id in :ids) order by u.id
            """, Object.class).setParameter("user", userId).setParameter("ids", stimulusIds)
            .setLockMode(LockModeType.PESSIMISTIC_READ).getResultList();
        var counts = entities.createQuery(
            "select count(i.id) " + APPROVED
                + " and s.id in :ids group by s.id",
            Long.class
        )
            .setParameter("user", userId).setParameter("ids", stimulusIds).getResultList();
        return counts.size() == stimulusIds.size()
            ? counts.stream().mapToLong(Long::longValue).sum()
            : 0;
    }

    @Override
    public void save(Exam exam, List<String> stimulusIds) {
        entities.persist(exam);
        for (int position = 0; position < stimulusIds.size(); position++) {
            entities.persist(
                new ExamPart(
                    UUID.randomUUID().toString(),
                    exam.getId(),
                    stimulusIds.get(position),
                    position
                )
            );
        }
    }

    @Override
    public boolean delete(String userId, String id) {
        return entities.createQuery("delete from Exam e where e.userId = :user and e.id = :id")
            .setParameter("user", userId).setParameter("id", id).executeUpdate() == 1;
    }
}
