package studywell.uploads.domain.model;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class ItemReviewTest {
    @Test
    void rejectsAnAnnotatedAnswerWhoseLetterIsMissingFromTheOptions() {
        var issue = ItemReview.approvalIssue(
            "Where?",
            List.of(Map.of("key", "A"), Map.of("key", "B")),
            "C — a library",
            "reading",
            "multiple_choice_single"
        );
        assertEquals("invalid_answer_key", issue);
    }

    @Test
    void approvingAReadingStatementKeepsTheDisplayedChoices() {
        var review = ItemReview.create(
            "1",
            "The library is open.",
            "TRUE. Agrees\nFALSE. Contradicts\nNOT GIVEN. Not mentioned",
            "NOT GIVEN",
            "reading",
            "true_false_not_given",
            true
        );
        assertEquals(
            List.of("TRUE", "FALSE", "NOT GIVEN"),
            review.options().stream().map(option -> option.get("key")).toList()
        );
    }
}
