package studywell.practice.infrastructure.persistence;

import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import studywell.practice.domain.model.PracticeQuestion;
import studywell.practice.domain.model.PracticeSession;

interface PracticeSessionRepository extends JpaRepository<PracticeSession, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        select s from PracticeSession s
        where s.id = :id and s.userId = :userId and s.status = 'in_progress'
        """)
    Optional<PracticeSession> lockActive(String userId, String id);

    @Query("""
        select i.id, i.answerText, i.taskType from SessionItem si
        join ExamItem i on i.id = si.key.itemId
        where si.key.sessionId = :id and si.position = :position
        """)
    Optional<PracticeQuestion> question(String id, int position);

    @Query("select count(si) from SessionItem si where si.key.sessionId = :id")
    int size(String id);
}
