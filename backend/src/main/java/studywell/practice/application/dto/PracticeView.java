package studywell.practice.application.dto;

import java.util.List;

public record PracticeView(Session session, List<Item> items, List<Attempt> attempts) {
    public record Session(
        String id,
        String user_id,
        String upload_id,
        String skill,
        String task_type,
        int current_index,
        String status,
        String created_at,
        String completed_at,
        String exam_title
    ) {
    }
    public record Item(
        String id,
        String upload_id,
        String item_set_id,
        String number,
        int position,
        String prompt,
        String options_json,
        String skill,
        String task_type,
        String review_status,
        String source_ref_json,
        int session_position,
        String stimulus_title,
        String stimulus_content
    ) {
    }
    public record Attempt(
        String id,
        String session_id,
        String item_id,
        String submitted_answer,
        Integer is_correct,
        String created_at
    ) {
    }
    public record Upload(
        String id,
        String original_name,
        String display_title,
        String created_at,
        long item_count
    ) {
    }
    public record Filter(String upload_id, String skill, String task_type) {
    }
    public record Options(List<Upload> uploads, List<Filter> filters) {
    }
    public record StartRequest(
        String upload_id,
        String skill,
        String task_type,
        String stimulus_id,
        String exam_id,
        String scope
    ) {
    }
    public record Started(String sessionId, int count) {
    }
    public record Submission(PracticeView data, String notice) {
    }
    public record History(List<HistoryRow> rows) {
    }
    public record HistoryRow(
        String id,
        String user_id,
        String upload_id,
        String skill,
        String task_type,
        int current_index,
        String status,
        String created_at,
        String completed_at,
        String exam_title,
        long answered,
        long correct,
        long scored
    ) {
    }
}
