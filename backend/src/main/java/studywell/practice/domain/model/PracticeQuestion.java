package studywell.practice.domain.model;

import java.util.Arrays;
import java.util.Locale;
import java.util.stream.Collectors;

public record PracticeQuestion(String id, String answerText) {
    public Integer grade(String answer) {
        if (answerText == null || answerText.isBlank())
            return null;
        String expected = answerText.trim().toLowerCase(Locale.ROOT);
        String actual = answer.trim().toLowerCase(Locale.ROOT);
        boolean matches = expected.contains(",")
            ? normalize(actual).equals(normalize(expected))
            : actual.equals(expected);
        return matches ? 1 : 0;
    }

    private static String normalize(String value) {
        return Arrays.stream(value.split(","))
            .map(String::trim)
            .filter(part -> !part.isEmpty())
            .sorted()
            .collect(Collectors.joining(","));
    }
}
