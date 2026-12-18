package studywell.uploads.infrastructure.analysis;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("studywell.upload-stream")
public record UploadStreamSettings(
    String key,
    String group,
    String dlqKey,
    int concurrency,
    int maxRetries,
    long retryDelayMs,
    long claimIdleSeconds,
    long maxLength,
    long dlqMaxLength,
    long pollMs,
    long recoverySeconds,
    int shutdownSeconds,
    int claimBatch
) {
    public UploadStreamSettings {
        if (key == null ||
            key.isBlank() ||
            group == null ||
            group.isBlank() ||
            dlqKey == null ||
            dlqKey.isBlank() ||
            key.equals(dlqKey) ||
            concurrency < 1 ||
            concurrency > 16 ||
            maxRetries < 0 ||
            maxRetries > 10 ||
            retryDelayMs < 10 ||
            claimIdleSeconds < 5 ||
            maxLength < 1 ||
            dlqMaxLength < 1 ||
            pollMs < 1 ||
            recoverySeconds < 1 ||
            shutdownSeconds < 1 ||
            claimBatch < 1) {
            throw new IllegalArgumentException("Invalid upload stream configuration");
        }
    }
}
