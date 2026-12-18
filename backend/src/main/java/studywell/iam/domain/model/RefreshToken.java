package studywell.iam.domain.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.experimental.Accessors;

@Getter
@Accessors(fluent = true)
@Entity
@Table(name = "refresh_tokens")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class RefreshToken {
    @Id
    private String tokenHash;
    private String familyId;
    private String userId;
    private long expiresAt;
    private String createdAt;
    private Long revokedAt;
    private String replacedByTokenHash;

    public RefreshToken(
        String digest,
        String familyId,
        String userId,
        long expiresAt,
        String createdAt
    ) {
        this.tokenHash = digest;
        this.familyId = familyId;
        this.userId = userId;
        this.expiresAt = expiresAt;
        this.createdAt = createdAt;
    }

    public boolean activeAt(long now) {
        return revokedAt == null && expiresAt > now;
    }

    public void replace(String digest, long now) {
        if (!activeAt(now))
            throw new IllegalStateException("Refresh token is inactive");
        revokedAt = now;
        replacedByTokenHash = digest;
    }
}
