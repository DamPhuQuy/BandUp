package studywell.uploads.infrastructure.analysis;

import java.io.UncheckedIOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import jakarta.annotation.PreDestroy;

import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.SmartLifecycle;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.Range;
import org.springframework.data.redis.connection.RedisStreamCommands.XAddOptions;
import org.springframework.data.redis.connection.stream.Consumer;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.PendingMessage;
import org.springframework.data.redis.connection.stream.PendingMessages;
import org.springframework.data.redis.connection.stream.ReadOffset;
import org.springframework.data.redis.connection.stream.RecordId;
import org.springframework.data.redis.connection.stream.StreamOffset;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.serializer.RedisSerializer;
import org.springframework.data.redis.stream.StreamMessageListenerContainer;
import org.springframework.data.redis.stream.StreamMessageListenerContainer.StreamMessageListenerContainerOptions;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;

import studywell.uploads.application.port.AnalysisQueue;
import studywell.uploads.application.usecase.AnalyzeUploadUseCase;
import studywell.uploads.domain.exception.PermanentFailureException;

@Component
@RequiredArgsConstructor
public class UploadAnalysisQueue implements AnalysisQueue, SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(UploadAnalysisQueue.class);
    private final AnalyzeUploadUseCase processor;
    private final StringRedisTemplate redis;
    private final UploadStreamSettings settings;
    private final String consumerPrefix = "worker-" + UUID.randomUUID().toString().substring(0, 8);
    private ThreadPoolTaskExecutor workerExecutor;
    private ScheduledExecutorService scheduler;
    private volatile StreamMessageListenerContainer<
        String,
        MapRecord<String, String, String>> container;

    private void createExecutors() {
        this.workerExecutor = new ThreadPoolTaskExecutor();
        this.workerExecutor.setCorePoolSize(settings.concurrency());
        this.workerExecutor.setMaxPoolSize(settings.concurrency());
        this.workerExecutor.setThreadNamePrefix("studywell-upload-worker-");
        this.workerExecutor.setWaitForTasksToCompleteOnShutdown(true);
        this.workerExecutor.setAwaitTerminationSeconds(settings.shutdownSeconds());
        this.workerExecutor.initialize();

        this.scheduler = Executors.newSingleThreadScheduledExecutor(task -> {
            Thread thread = new Thread(task, "studywell-upload-recovery");
            thread.setDaemon(true);
            return thread;
        });
    }

    @Override
    @EventListener(ApplicationReadyEvent.class)
    public synchronized void start() {
        if (isRunning())
            return;
        ensureGroup();
        createExecutors();
        var options = StreamMessageListenerContainerOptions.builder()
            .pollTimeout(Duration.ofMillis(settings.pollMs()))
            .batchSize(1)
            .executor(workerExecutor)
            .serializer(RedisSerializer.string())
            .errorHandler(ex -> {
                if (isRunning())
                    log.warn("Redis stream listener error: {}", ex.getMessage());
            })
            .build();
        var listenerContainer = StreamMessageListenerContainer.create(
            redis.getRequiredConnectionFactory(),
            options
        );
        for (int i = 0; i < settings.concurrency(); i++) {
            listenerContainer.receive(
                Consumer.from(settings.group(), consumerPrefix + "-" + i),
                StreamOffset.create(settings.key(), ReadOffset.lastConsumed()),
                this::onMessage
            );
        }
        this.container = listenerContainer;
        listenerContainer.start();
        scheduler.scheduleWithFixedDelay(
            this::recoverPendingAndOutbox,
            settings.recoverySeconds(),
            settings.recoverySeconds(),
            TimeUnit.SECONDS
        );
        enqueueRecoverable(true);
    }

    public void enqueue(String uploadId, String attemptId) {
        publishToStream(uploadId, attemptId, 0);
    }

    private void onMessage(MapRecord<String, String, String> record) {
        Map<String, String> body = record.getValue();
        String uploadId = body.get("uploadId");
        String attemptId = body.get("attemptId");
        int retryCount = parseInt(body.get("retryCount"), 0);
        if (uploadId == null || uploadId.isBlank() || attemptId == null || attemptId.isBlank()) {
            sendToDlq(
                String.valueOf(uploadId),
                String.valueOf(attemptId),
                "malformed_message",
                "missing uploadId or attemptId",
                retryCount
            );
            acknowledge(record.getId());
            return;
        }

        Long leaseUntil = processor.claim(uploadId, attemptId);
        if (leaseUntil == null) {
            acknowledge(record.getId());
            return;
        }

        try {
            processor.analyzeAndSavePreview(uploadId, attemptId, leaseUntil);
        } catch (Exception ex) {
            handleFailure(uploadId, attemptId, leaseUntil, retryCount, ex);
        } finally {
            acknowledge(record.getId());
        }
    }

    private void handleFailure(
        String uploadId,
        String attemptId,
        long leaseUntil,
        int retryCount,
        Exception ex
    ) {
        String errorCode = classifyError(ex);
        String detail =
            ex instanceof UploadAnalysisException uae
                ? uae.code()
                : ex.getClass().getSimpleName() + ": " + ex.getMessage();
        boolean permanent =
            ex instanceof PermanentFailureException || "preview_too_large".equals(errorCode);
        if (!permanent &&
            retryCount < settings.maxRetries() &&
            processor.releaseForRetry(uploadId, attemptId, leaseUntil)) {
            log.warn(
                "Upload analysis failed for uploadId={} attemptId={} (retry {}/{}): {}",
                uploadId,
                attemptId,
                retryCount + 1,
                settings.maxRetries(),
                detail
            );
            long backoffMs = settings.retryDelayMs() * (1L << Math.min(retryCount, 5));
            scheduler.schedule(
                () -> publishToStream(uploadId, attemptId, retryCount + 1),
                backoffMs,
                TimeUnit.MILLISECONDS
            );
            return;
        }

        log.error(
            "Upload analysis permanently failed for uploadId={} attemptId={}: {}",
            uploadId,
            attemptId,
            detail,
            ex
        );
        processor.markFailed(uploadId, attemptId, leaseUntil, errorCode);
        sendToDlq(uploadId, attemptId, errorCode, detail, retryCount);
    }

    private void recoverPendingAndOutbox() {
        if (!isRunning())
            return;
        try {
            reclaimIdlePending();
            enqueueRecoverable(false);
        } catch (RuntimeException ex) {
            if (isRunning())
                log.warn("Stream recovery tick failed: {}", ex.getMessage());
        }
    }

    private void reclaimIdlePending() {
        var streams = redis.opsForStream();
        PendingMessages pending = streams.pending(
            settings.key(),
            settings.group(),
            Range.unbounded(),
            settings.claimBatch(),
            Duration.ofSeconds(settings.claimIdleSeconds())
        );
        if (pending.isEmpty())
            return;

        String claimConsumer = consumerPrefix + "-reclaim";
        for (PendingMessage message : pending) {
            var claimed = streams.claim(
                settings.key(),
                settings.group(),
                claimConsumer,
                Duration.ofSeconds(settings.claimIdleSeconds()),
                message.getId()
            );
            if (claimed == null)
                continue;
            for (var record : claimed) {
                String uploadId = String.valueOf(record.getValue().get("uploadId"));
                String attemptId = String.valueOf(record.getValue().get("attemptId"));
                int retryCount = parseInt(String.valueOf(record.getValue().get("retryCount")), 0);
                int nextRetry = Math.max(retryCount + 1, (int) message.getTotalDeliveryCount());
                if (nextRetry <= settings.maxRetries()) {
                    publishToStream(uploadId, attemptId, nextRetry);
                } else {
                    processor.markFailedStuck(uploadId, attemptId, "analysis_failed");
                    sendToDlq(
                        uploadId,
                        attemptId,
                        "delivery_limit_exceeded",
                        "exceeded max redeliveries",
                        retryCount
                    );
                }
                acknowledge(record.getId());
            }
        }
    }

    private void enqueueRecoverable(boolean includeFreshQueued) {
        for (var job : processor.findRecoverable(includeFreshQueued)) {
            String uploadId = job.id();
            String attemptId = job.attemptId();
            if (uploadId != null && attemptId != null && !attemptId.isBlank()) {
                publishToStream(uploadId, attemptId, 0);
            }
        }
    }

    private void publishToStream(String uploadId, String attemptId, int retryCount) {
        try {
            Map<String, String> payload = Map.of(
                "uploadId",
                uploadId,
                "attemptId",
                attemptId,
                "retryCount",
                Integer.toString(retryCount)
            );
            redis
                .opsForStream()
                .add(
                    StreamRecords.newRecord().ofMap(payload).withStreamKey(settings.key()),
                    XAddOptions.maxlen(settings.maxLength()).approximateTrimming(true)
                );
        } catch (RuntimeException ex) {
            log.warn(
                "Failed to publish uploadId={} attemptId={} to Redis stream {}: {}",
                uploadId,
                attemptId,
                settings.key(),
                ex.getMessage()
            );
        }
    }

    private void ensureGroup() {
        try {
            byte[] keyBytes = redis.getStringSerializer().serialize(settings.key());
            if (keyBytes == null)
                return;
            redis.execute(
                (RedisCallback<String>) connection -> connection
                    .streamCommands()
                    .xGroupCreate(keyBytes, settings.group(), ReadOffset.from("0"), true)
            );
        } catch (RuntimeException ex) {
            if (!hasMessage(ex, "BUSYGROUP")) {
                log.warn(
                    "Could not ensure Redis consumer group {} on {}: {}",
                    settings.group(),
                    settings.key(),
                    ex.getMessage()
                );
            }
        }
    }

    private void acknowledge(RecordId id) {
        try {
            redis.opsForStream().acknowledge(settings.key(), settings.group(), id);
        } catch (RuntimeException ex) {
            log.warn(
                "Failed to acknowledge record {} on {}: {}",
                id,
                settings.key(),
                ex.getMessage()
            );
        }
    }

    private void sendToDlq(
        String uploadId,
        String attemptId,
        String errorCode,
        String detail,
        int retryCount
    ) {
        try {
            Map<String, String> payload = Map.of(
                "uploadId",
                uploadId == null ? "" : uploadId,
                "attemptId",
                attemptId == null ? "" : attemptId,
                "errorCode",
                errorCode == null ? "analysis_failed" : errorCode,
                "detail",
                detail == null ? "" : detail.substring(0, Math.min(500, detail.length())),
                "retryCount",
                Integer.toString(retryCount),
                "failedAt",
                Instant.now().toString()
            );
            redis
                .opsForStream()
                .add(
                    StreamRecords.newRecord().ofMap(payload).withStreamKey(settings.dlqKey()),
                    XAddOptions.maxlen(settings.dlqMaxLength()).approximateTrimming(true)
                );
        } catch (RuntimeException ex) {
            log.warn("Failed to append DLQ entry for uploadId={}: {}", uploadId, ex.getMessage());
        }
    }

    private static String classifyError(Exception ex) {
        if (ex instanceof PermanentFailureException pf)
            return pf.code();
        if (ex instanceof UploadAnalysisException)
            return "llm_unavailable";
        if (ex instanceof UncheckedIOException io &&
            io.getCause() != null &&
            "preview_too_large".equals(io.getCause().getMessage())) {
            return "preview_too_large";
        }
        return "analysis_failed";
    }

    private static int parseInt(String value, int fallback) {
        if (value == null || value.isBlank())
            return fallback;
        try {
            return Integer.parseInt(value);
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static boolean hasMessage(Throwable ex, String token) {
        for (Throwable cur = ex; cur != null; cur = cur.getCause()) {
            if (cur.getMessage() != null && cur.getMessage().contains(token))
                return true;
        }
        return false;
    }

    @Override
    @PreDestroy
    public synchronized void stop() {
        if (container == null)
            return;
        var active = container;
        container = null;
        active.stop();
        workerExecutor.shutdown();
        scheduler.shutdownNow();
    }

    @Override
    public boolean isRunning() {
        return container != null;
    }

    @Override
    public boolean isAutoStartup() {
        return false;
    }

    @Override
    public int getPhase() {
        return Integer.MAX_VALUE;
    }

    public static class UploadAnalysisException extends RuntimeException {

        private final String code;

        public UploadAnalysisException(String code, Throwable cause) {
            super(code, cause);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }
}
