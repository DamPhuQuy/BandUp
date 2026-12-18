package studywell.uploads.application.dto;

import studywell.uploads.domain.model.Upload;

public record UploadView(
    String id,
    String original_name,
    String display_title,
    String media_type,
    long size_bytes,
    String status,
    String analysis_method,
    String analysis_version,
    int preview_pending,
    String error_code,
    String created_at,
    String updated_at,
    Long item_count,
    Long approved_count
) {
    public UploadView(Upload upload, Long total, Long approved) {
        this(
            upload.getId(), upload.getOriginalName(), upload.getDisplayTitle(),
            upload.getMediaType(), upload.getSizeBytes(), upload.getStatus(),
            upload.getAnalysisMethod(), upload.getAnalysisVersion(), upload.getPreviewPending(),
            upload.getErrorCode(), upload.getCreatedAt(), upload.getUpdatedAt(), total, approved
        );
    }

    public record Stimulus(
        String id,
        String upload_id,
        int position,
        String kind,
        String title,
        String content,
        String source_ref_json
    ) {
    }

    public record ItemSet(
        String id,
        String upload_id,
        String stimulus_id,
        int position,
        String instructions,
        String source_ref_json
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
        String answer_text,
        String skill,
        String task_type,
        String review_status,
        String source_ref_json
    ) {
    }
}
