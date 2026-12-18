package studywell.uploads.domain.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "items")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
public class ExamItem {
    @Id
    private String id;
    private String uploadId;
    private String itemSetId;
    private String number;
    private int position;
    private String prompt;
    private String optionsJson;
    private String answerText;
    private String skill;
    private String taskType;
    private String reviewStatus;
    private String sourceRefJson;

    public void review(ItemReview review, String optionsJson) {
        number = review.number();
        prompt = review.prompt();
        this.optionsJson = optionsJson;
        answerText = review.answer();
        skill = review.skill();
        taskType = review.type();
        reviewStatus = review.approve() ? "approved" : "needs_review";
    }

    public void approve() {
        reviewStatus = "approved";
    }
}
