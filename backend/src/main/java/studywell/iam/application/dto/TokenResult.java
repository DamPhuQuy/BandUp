package studywell.iam.application.dto;

public record TokenResult(
    User user,
    String accessToken,
    String refreshToken,
    String csrfToken,
    String familyId,
    long refreshExpiresAt
) {
}
