package studywell.practice.domain.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "attempts")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
public class PracticeAttempt {
    @Id
    private String id;
    private String sessionId;
    private String itemId;
    private String submittedAnswer;
    private Integer isCorrect;
    private String createdAt;
}
