package studywell.uploads.application.dto;

public record ReviewItem(
    String action,
    String number,
    String prompt,
    String options,
    String answer,
    String skill,
    String taskType
) {
}
