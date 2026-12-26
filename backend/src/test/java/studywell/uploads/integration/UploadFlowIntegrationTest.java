package studywell.uploads.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Range;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.core.StringRedisTemplate;
import tools.jackson.databind.ObjectMapper;

import studywell.JpaIntegrationTest;
import studywell.shared.exception.DomainException;
import studywell.uploads.application.dto.ReviewItem;
import studywell.uploads.application.service.UploadAnalysisProcessor;
import studywell.uploads.application.service.UploadService;
import studywell.uploads.domain.model.ExamExtraction;
import studywell.uploads.infrastructure.analysis.UploadAnalysisQueue;
import studywell.uploads.infrastructure.analysis.UploadStreamSettings;
import studywell.uploads.infrastructure.storage.UploadFileStore;

class UploadFlowIntegrationTest extends JpaIntegrationTest {
    @Autowired
    private StringRedisTemplate redis;
    @Autowired
    private UploadService uploads;
    @Autowired
    private UploadAnalysisQueue queue;
    @Autowired
    private UploadFileStore files;
    @Autowired
    private UploadStreamSettings settings;
    @Autowired
    private ObjectMapper json;
    @Autowired
    private UploadAnalysisProcessor processor;

    @BeforeEach
    void setup() {
        jdbc.update(
            "INSERT INTO users(id,email,display_name,password_hash,created_at) "
                + "VALUES(?,?,?,?,?) ON CONFLICT (id) DO NOTHING",
            OWNER,
            OWNER + "@test.invalid",
            "Owner",
            "test",
            "now"
        );
        jdbc.update(
            "INSERT INTO users(id,email,display_name,password_hash,created_at) "
                + "VALUES(?,?,?,?,?) ON CONFLICT (id) DO NOTHING",
            OTHER,
            OTHER + "@test.invalid",
            "Other",
            "test",
            "now"
        );
    }

    @Test
    void uploadIsPrivateReviewMustBeConfirmedAndDuplicatesAreFenced() throws Exception {
        when(
            analyzer.analyze(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString()
            )
        )
            .thenReturn(extractionResult());
        String uploadId = uploads.create(
            OWNER,
            "practice.png",
            new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a},
            "Practice",
            true
        ).get("id");
        verify(analyzer, timeout(5000)).analyze(
            org.mockito.ArgumentMatchers.any(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString()
        );
        waitForStatus(uploadId, "needs_review", 1);

        assertEquals("preview", uploads.detail(OWNER, uploadId).get("mode"));
        assertThrows(DomainException.class, () -> uploads.source(OTHER, uploadId));
        assertThrows(
            DomainException.class,
            () -> uploads.confirmPreview(OWNER, uploadId, false, null)
        );
        uploads.confirmPreview(OWNER, uploadId, true, null);
        assertEquals(
            1,
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM items WHERE upload_id=?",
                Integer.class,
                uploadId
            )
        );
        assertThrows(
            DomainException.class,
            () -> uploads.confirmPreview(OWNER, uploadId, true, null)
        );

        String itemId = jdbc.queryForObject(
            "SELECT id FROM items WHERE upload_id=?",
            String.class,
            uploadId
        );
        uploads.reviewItem(
            OWNER,
            itemId,
            new ReviewItem("approve", "1", "Choose a response", "", "", "reading", "short_answer")
        );
        assertEquals(
            "complete",
            jdbc.queryForObject(
                "SELECT status FROM uploads WHERE id=?",
                String.class,
                uploadId
            )
        );

        assertThrows(
            DomainException.class,
            () -> uploads.create(
                OWNER,
                "practice.png",
                new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a},
                "No consent",
                false
            )
        );
        assertThrows(
            DomainException.class,
            () -> uploads.create(
                OWNER,
                "practice.pdf",
                new byte[]{1, 2, 3},
                "Wrong signature",
                true
            )
        );
        var summary = uploads.list(OWNER).getFirst();
        assertEquals(1L, summary.item_count());
        assertEquals(1L, summary.approved_count());
        assertTrue(uploads.list(OTHER).isEmpty());
        var detail = json.valueToTree(uploads.detail(OWNER, uploadId));
        var upload = detail.get("upload");
        assertEquals("Practice", upload.get("display_title").asString());
        for (var field : List.of("stored_path", "sha256", "user_id", "analysis_attempt_id")) {
            assertFalse(upload.has(field));
        }
        assertEquals(itemId, detail.get("items").get(0).get("id").asString());
        String attempt = jdbc.queryForObject(
            "SELECT analysis_attempt_id FROM uploads WHERE id=?",
            String.class,
            uploadId
        );
        queue.enqueue(uploadId, attempt);
        queue.enqueue(uploadId, attempt);
        Thread.sleep(150);
        verify(analyzer, times(1)).analyze(
            org.mockito.ArgumentMatchers.any(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString()
        );
    }

    @Test
    void restartRecoveryProcessesPersistedQueueOnce() throws Exception {
        when(
            analyzer.analyze(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString()
            )
        )
            .thenReturn(extractionResult());
        String uploadId = UUID.randomUUID().toString();
        String attemptId = UUID.randomUUID().toString();
        seedQueued(uploadId, attemptId);
        queue.stop();
        queue.start();
        waitForStatus(uploadId, "needs_review", 1);
        verify(analyzer, times(1)).analyze(
            org.mockito.ArgumentMatchers.any(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString()
        );
    }

    @Test
    void retriesTransientFailureViaRedisRetryQueueAndSucceeds() throws Exception {
        when(
            analyzer.analyze(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString()
            )
        )
            .thenThrow(new UploadAnalysisQueue.UploadAnalysisException("openai:503", null))
            .thenReturn(extractionResult());

        String uploadId = uploads.create(
            OWNER,
            "retry.png",
            new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a},
            "Retry",
            true
        ).get("id");

        waitForStatus(uploadId, "needs_review", 1);
        verify(analyzer, times(2)).analyze(
            org.mockito.ArgumentMatchers.any(),
            org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString()
        );
    }

    @Test
    void exhaustedRetriesMoveUploadToDlqAndMarkFailed() throws Exception {
        when(
            analyzer.analyze(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString()
            )
        )
            .thenThrow(
                new UploadAnalysisQueue.UploadAnalysisException("openai:503;gemini:503", null)
            );

        String uploadId = uploads.create(
            OWNER,
            "dlq.png",
            new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a},
            "DLQ",
            true
        ).get("id");

        waitForStatus(uploadId, "failed", 0);
        assertEquals(
            "llm_unavailable",
            jdbc.queryForObject(
                "SELECT error_code FROM uploads WHERE id=?",
                String.class,
                uploadId
            )
        );
        List<MapRecord<String, Object, Object>> dlq = redis.opsForStream()
            .range(settings.dlqKey(), Range.unbounded());
        assertTrue(dlq != null && dlq.size() == 1);
        assertEquals(uploadId, dlq.getFirst().getValue().get("uploadId"));
        assertEquals("llm_unavailable", dlq.getFirst().getValue().get("errorCode"));
    }

    @Test
    void staleWorkerCannotFailOrReleaseAReclaimedUpload() throws Exception {
        String id = UUID.randomUUID().toString();
        String attempt = UUID.randomUUID().toString();
        seedQueued(id, attempt);
        assertTrue(processor.findRecoverable(false).isEmpty());
        assertNull(processor.claim(id, "old-attempt"));
        long lease = processor.claim(id, attempt);
        assertNull(processor.claim(id, attempt));
        jdbc.update("update uploads set analysis_lease_until = 1 where id = ?", id);
        assertEquals(id, processor.findRecoverable(false).getFirst().id());
        long current = processor.claim(id, attempt);
        assertTrue(current >= lease);
        processor.markFailed(id, attempt, 1, "stale");
        assertFalse(processor.releaseForRetry(id, attempt, 1));
        assertEquals("processing", uploads.list(OWNER).getFirst().status());
        assertTrue(processor.releaseForRetry(id, attempt, current));
        assertEquals("queued", uploads.list(OWNER).getFirst().status());
    }

    @Test
    void leaseChangedDuringAnalysisPreventsPreviewWrite() throws Exception {
        String id = UUID.randomUUID().toString();
        String attempt = UUID.randomUUID().toString();
        seedQueued(id, attempt);
        long lease = processor.claim(id, attempt);
        when(
            analyzer.analyze(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString()
            )
        )
            .thenAnswer(call -> {
                jdbc.update(
                    "update uploads set analysis_lease_until = ? where id = ?",
                    lease + 1,
                    id
                );
                return extractionResult();
            });
        processor.analyzeAndSavePreview(id, attempt, lease);
        assertNull(files.readPreview(OWNER, id));
        assertEquals("processing", uploads.list(OWNER).getFirst().status());
        assertTrue(processor.releaseForRetry(id, attempt, lease + 1));
    }

    @Test
    void manualItemsArePrivateAndOnlyValidItemsAreBulkApproved() throws Exception {
        String id = UUID.randomUUID().toString();
        seedQueued(id, UUID.randomUUID().toString());
        jdbc.update("update uploads set status = 'needs_review' where id = ?", id);
        assertThrows(DomainException.class, () -> uploads.addManualItem(OTHER, id));
        uploads.addManualItem(OWNER, id);
        uploads.addManualItem(OWNER, id);
        var detail = json.valueToTree(uploads.detail(OWNER, id));
        assertEquals(1, detail.get("stimuli").size());
        assertEquals(1, detail.get("item_sets").size());
        var items = detail.get("items");
        assertEquals("1", items.get(0).get("number").asString());
        assertEquals("2", items.get(1).get("number").asString());
        var edit = new ReviewItem("save", null, "Question?", "", "A", "reading", "short_answer");
        String itemId = items.get(0).get("id").asString();
        assertThrows(DomainException.class, () -> uploads.reviewItem(OTHER, itemId, edit));
        uploads.reviewItem(OWNER, itemId, edit);
        var result = uploads.bulkApprove(OWNER, id);
        assertEquals(1, result.get("approved"));
        assertEquals(1, result.get("skipped"));
        assertEquals("1 question approved. 1 question still needs review.", result.get("notice"));
        assertEquals("needs_review", uploads.list(OWNER).getFirst().status());
        assertEquals(1L, uploads.list(OWNER).getFirst().approved_count());
        uploads.delete(OWNER, id);
        assertTrue(uploads.list(OWNER).isEmpty());
        assertEquals(0, jdbc.queryForObject("select count(*) from items", Integer.class));
    }

    @Test
    void selectionUsesOnlyValidatedStoredQuestions() throws Exception {
        String id = UUID.randomUUID().toString();
        seedQueued(id, UUID.randomUUID().toString());
        jdbc.update("UPDATE uploads SET status='needs_review',preview_pending=1 WHERE id=?", id);
        var preview = ExamExtraction.map(extractionResult());
        preview.put("analysis_version", ExamExtraction.VERSION);
        var extraction = ExamExtraction.map(preview.get("extraction"));
        preview.put("extraction", extraction);
        var first = ExamExtraction.map(ExamExtraction.list(extraction.get("stimuli")).getFirst());
        var second = ExamExtraction.map(first);
        second.put("content", "Second passage");
        var group = ExamExtraction.map(ExamExtraction.list(first.get("groups")).getFirst());
        var selected = ExamExtraction.map(group);
        var question = ExamExtraction.map(ExamExtraction.list(group.get("questions")).getFirst());
        question.put("number", "14");
        selected.put("questions", List.of(question));
        var empty = ExamExtraction.map(group);
        empty.put("questions", List.of());
        second.put("groups", List.of(group, selected, empty));
        extraction.put("stimuli", List.of(first, second));
        files.writePreview(OWNER, id, json.writeValueAsBytes(preview));

        var part = Map.of("index", 1);
        for (List<?> invalid : List.of(
            List.of(),
            List.of(part, part),
            List.of(Map.of("index", 2)),
            List.of(Map.of("index", 1.5)),
            List.of(Map.of("index", -1)),
            List.of(Map.of("index", 1, "content", "forged")),
            List.of(Map.of("index", 1, "title", "x".repeat(121))),
            List.of(Map.of("index", 1, "group_indices", List.of())),
            List.of(Map.of("index", 1, "group_indices", List.of(1, 1))),
            List.of(Map.of("index", 1, "group_indices", List.of(3))),
            List.of(Map.of("index", 1, "group_indices", List.of(2)))
        )) {
            var error = assertThrows(
                DomainException.class,
                () -> uploads.confirmPreview(OWNER, id, true, invalid)
            );
            assertEquals("invalid_preview_selection", error.code());
        }

        uploads.confirmPreview(
            OWNER,
            id,
            true,
            List.of(
                Map.of("index", 1, "title", "Reading Passage 2", "group_indices", List.of(1))
            )
        );
        assertEquals(
            "Reading Passage 2",
            jdbc.queryForObject(
                "SELECT title FROM stimuli WHERE upload_id=?",
                String.class,
                id
            )
        );
        assertEquals(
            "Second passage",
            jdbc.queryForObject(
                "SELECT content FROM stimuli WHERE upload_id=?",
                String.class,
                id
            )
        );
        assertEquals(
            "14",
            jdbc.queryForObject(
                "SELECT number FROM items WHERE upload_id=?",
                String.class,
                id
            )
        );
    }

    private void seedQueued(String uploadId, String attemptId) throws Exception {
        byte[] image = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a};
        String storedPath = files.save(OWNER, uploadId, ".png", image);
        jdbc.update(
            "INSERT INTO uploads(id,user_id,original_name,display_title,stored_path,media_type,"
                + "size_bytes,sha256,status,analysis_attempt_id,created_at,updated_at) "
                + "VALUES(?,?,?,?,?, ?,?,?,'queued',?,?,?)",
            uploadId,
            OWNER,
            "restart.png",
            "Restart",
            storedPath,
            "image/png",
            image.length,
            "test",
            attemptId,
            java.time.Instant.now().toString(),
            java.time.Instant.now().toString()
        );
    }

    private void waitForStatus(String id, String status, int previewPending)
        throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            String actual = jdbc.queryForObject(
                "SELECT status FROM uploads WHERE id=?",
                String.class,
                id
            );
            Integer pending = jdbc.queryForObject(
                "SELECT preview_pending FROM uploads WHERE id=?",
                Integer.class,
                id
            );
            if (status.equals(actual) && pending != null && pending == previewPending)
                return;
            Thread.sleep(20);
        }
        throw new AssertionError("analysis did not reach expected status " + status);
    }

    private static Map<String, Object> extractionResult() {
        Map<String, String> source = Map.of("page", "", "line", "", "excerpt", "");
        Map<String, Object> question = Map.of(
            "number",
            "1",
            "prompt",
            "Choose a response",
            "options",
            List.of(),
            "answer_text",
            "",
            "source_ref",
            source,
            "answer_source_ref",
            source
        );
        Map<String, Object> group = Map.of(
            "instructions",
            "",
            "skill",
            "reading",
            "task_type",
            "short_answer",
            "source_ref",
            source,
            "questions",
            List.of(question)
        );
        Map<String, Object> stimulus = Map.of(
            "kind",
            "passage",
            "title",
            "Practice",
            "content",
            "A passage.",
            "source_ref",
            source,
            "groups",
            List.of(group)
        );
        Map<String, Object> extraction = Map.of(
            "document_title",
            "Practice",
            "warnings",
            List.of(),
            "stimuli",
            List.of(stimulus)
        );
        return Map.of("provider", "openai", "model", "test-model", "extraction", extraction);
    }
}
