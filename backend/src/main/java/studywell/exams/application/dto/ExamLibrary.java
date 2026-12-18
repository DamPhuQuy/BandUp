package studywell.exams.application.dto;

import java.util.List;

public record ExamLibrary(List<Part> parts, List<Entry> exams) {
    public record Part(
        String id,
        String upload_id,
        String title,
        String upload_title,
        int position,
        long item_count,
        String skill
    ) {
    }

    public record Entry(String id, String title, List<Part> parts, boolean ready) {
    }

    public record Created(String id) {
    }
}
