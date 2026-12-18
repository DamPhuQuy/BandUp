package studywell.iam.infrastructure.web;

import tools.jackson.databind.annotation.JsonDeserialize;

public record LoginRequest(
    @JsonDeserialize(using = AuthRequestText.class)
    String email,
    @JsonDeserialize(using = AuthRequestText.class)
    String password
) {
}
