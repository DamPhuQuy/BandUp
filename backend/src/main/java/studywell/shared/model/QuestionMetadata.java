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

    // Printed answer keys may repeat the option after its letter, e.g. "B — a library".
    public static String answerKey(String taskType, String answer) {
        return "multiple_choice_single".equals(taskType)
            ? answer.replaceFirst("(?i)^([a-h])\\s+[-–—]\\s+.+$", "$1")
            : answer;
    }

    private QuestionMetadata() {
    }
}
