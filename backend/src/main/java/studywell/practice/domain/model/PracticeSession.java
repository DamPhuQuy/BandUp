package studywell.practice.domain.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "practice_sessions")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PracticeSession {
    @Id
    private String id;
    private String userId;
    private String uploadId;
    private String examId;
    private String scopeTitle;
    private String skill;
    private String taskType;
    private int currentIndex;
    private String status;
    private String createdAt;
    private String completedAt;

    public PracticeSession(
        String id,
        String userId,
        String uploadId,
        String examId,
        String scopeTitle,
        String skill,
        String taskType,
        String createdAt
    ) {
        this.id = id;
        this.userId = userId;
        this.uploadId = uploadId;
        this.examId = examId;
        this.scopeTitle = scopeTitle;
        this.skill = skill;
        this.taskType = taskType;
        this.createdAt = createdAt;
        status = "in_progress";
    }

    public void advance(int index, String completedAt) {
        currentIndex = index;
        this.completedAt = completedAt;
        status = completedAt == null ? "in_progress" : "complete";
    }
}
