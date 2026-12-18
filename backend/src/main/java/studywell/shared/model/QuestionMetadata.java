package studywell.shared.model;

import java.util.List;

public final class QuestionMetadata {
    public static final int MAX_QUESTIONS = 2000;
    public static final List<String> SKILLS = List.of(
        "listening",
        "reading",
        "speaking",
        "unknown",
        "writing"
    );
    public static final List<String> TASK_TYPES = List.of(
        "matching",
        "multiple_choice_multi",
        "multiple_choice_single",
        "sentence_completion",
        "short_answer",
        "true_false_not_given",
        "unknown",
        "yes_no_not_given"
    );

    private QuestionMetadata() {
    }
}
