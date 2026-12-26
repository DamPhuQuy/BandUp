package studywell.uploads.application.service;

import java.io.IOException;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import studywell.shared.exception.DomainException;
import studywell.uploads.application.dto.ReviewItem;
import studywell.uploads.application.dto.UploadSource;
import studywell.uploads.application.dto.UploadView;
import studywell.uploads.application.port.AnalysisQueue;
import studywell.uploads.application.port.UploadRepository;
import studywell.uploads.application.port.UploadStorage;
import studywell.uploads.application.usecase.UploadUseCase;
import studywell.uploads.domain.exception.UploadErrors;
import studywell.uploads.domain.model.ExamExtraction;
import studywell.uploads.domain.model.ItemReview;
import studywell.uploads.domain.model.Upload;
import studywell.uploads.domain.model.UploadValidator;

@Service
public class UploadService implements UploadUseCase {

    private static final String ID_PATTERN = "[0-9a-fA-F-]{36}";
    private final UploadRepository repository;
    private final UploadStorage files;
    private final ObjectMapper json;
    private final long maxBytes;
    private final int pollIntervalMs;
    private final AnalysisQueue queue;

    public UploadService(
        UploadRepository repository,
        UploadStorage files,
        ObjectMapper json,
        AnalysisQueue queue,
        @Value("${studywell.max-upload-mb}")
        long maxUploadMb,
        @Value("${studywell.status-poll-ms}")
        int pollIntervalMs
    ) {
        this.repository = repository;
        this.files = files;
        this.json = json;
        this.queue = queue;
        this.maxBytes = maxUploadMb << 20;
        if (pollIntervalMs <= 0)
            throw new IllegalArgumentException(
                "STATUS_POLL_MS must be positive"
            );
        this.pollIntervalMs = pollIntervalMs;
    }

    public List<UploadView> list(String userId) {
        return repository.list(userId);
    }

    @Transactional
    public Map<String, String> create(
        String userId,
        String filename,
        byte[] bytes,
        String title,
        boolean consent
    ) throws IOException {
        if (!consent)
            throw UploadErrors.badRequest(
                "provider_consent_required",
                "Before uploading, confirm that you agree to send this document to " +
                    "OpenAI and possibly Gemini for analysis."
            );
        if (bytes == null || bytes.length == 0)
            throw UploadErrors.badRequest(
                "empty_upload",
                "This file is empty."
            );
        if (bytes.length > maxBytes)
            throw new DomainException(
                DomainException.Kind.TOO_LARGE,
                "upload_too_large",
                "This file exceeds the upload limit."
            );
        UploadValidator.Validated valid = UploadValidator.validate(filename, bytes);
        String uploadId = UUID.randomUUID().toString();
        String attemptId = UUID.randomUUID().toString();
        String stored = files.save(userId, uploadId, valid.extension(), bytes);
        try {
            String displayTitle = title == null ? "" : title.trim();
            repository.insert(
                new Upload(
                    uploadId,
                    userId,
                    valid.safeName(),
                    displayTitle.isEmpty()
                        ? valid.safeName()
                        : displayTitle.substring(0, Math.min(120, displayTitle.length())),
                    stored,
                    valid.mediaType(),
                    bytes.length,
                    sha256(bytes),
                    attemptId
                )
            );
        } catch (RuntimeException ex) {
            files.remove(stored);
            throw ex;
        }
        enqueueAfterCommit(uploadId, attemptId);
        return Map.of("id", uploadId);
    }

    public UploadSource source(String userId, String uploadId) throws IOException {
        requireId(uploadId, "Document not found.");
        var row = ownerUpload(userId, uploadId);
        byte[] bytes = files.read(row.getStoredPath());
        if (bytes == null)
            throw UploadErrors.notFound(
                "source_missing",
                "The original file is unavailable."
            );
        return new UploadSource(row.getOriginalName(), bytes);
    }

    public void delete(String userId, String uploadId) throws IOException {
        requireId(uploadId, "Document not found.");
        var row = ownerUpload(userId, uploadId);
        repository.delete(userId, uploadId);
        files.deletePreview(userId, uploadId);
        files.remove(row.getStoredPath());
    }

    public Map<String, Object> detail(String userId, String uploadId) throws IOException {
        requireId(uploadId, "Document not found.");
        var upload = new UploadView(ownerUpload(userId, uploadId), null, null);
        if (upload.preview_pending() == 1)
            return previewDetail(
                userId,
                uploadId,
                upload
            );
        return Map.of(
            "upload",
            upload,
            "mode",
            "review",
            "pollIntervalMs",
            pollIntervalMs,
            "stimuli",
            repository.stimuli(uploadId),
            "item_sets",
            repository.itemSets(uploadId),
            "items",
            repository.items(uploadId)
        );
    }

    private Map<String, Object> previewDetail(
        String userId,
        String uploadId,
        UploadView upload
    ) throws IOException {
        byte[] bytes;
        try {
            bytes = files.readPreview(userId, uploadId);
            if (bytes == null)
                return Map.of(
                    "upload",
                    upload,
                    "mode",
                    "preview_recovery",
                    "recoveryReason",
                    "The preview is missing or unreadable. " +
                        "Run the analysis again to create a new preview."
                );
            return Map.of(
                "upload",
                upload,
                "mode",
                "preview",
                "preview",
                json.readValue(bytes, new TypeReference<Map<String, Object>>() {
                })
            );
        } catch (RuntimeException ex) {
            return Map.of(
                "upload",
                upload,
                "mode",
                "preview_recovery",
                "recoveryReason",
                "We couldn't read the analysis results. " +
                    "Run the analysis again to create a new preview."
            );
        }
    }

    @Transactional
    public void confirmPreview(
        String userId,
        String uploadId,
        boolean confirmed,
        List<?> parts
    ) throws IOException {
        requireId(uploadId, "Document not found.");
        if (!confirmed)
            throw UploadErrors.badRequest(
                "preview_confirmation_required",
                "Review the results, then check the box to confirm."
            );
        var upload = lockOwned(userId, uploadId);
        if (upload.getPreviewPending() != 1)
            throw UploadErrors.conflict(
                "preview_already_processed",
                "Reload the page to see the current status."
            );
        Map<String, Object> preview;
        try {
            byte[] stored = files.readPreview(userId, uploadId);
            if (stored == null)
                throw new IllegalArgumentException();
            preview = json.readValue(stored, new TypeReference<Map<String, Object>>() {
            });
            validatePreview(preview);
        } catch (Exception ex) {
            throw UploadErrors.conflict(
                "preview_invalid",
                "Run the analysis again to create a new preview."
            );
        }
        if (parts != null) {
            var extraction = ExamExtraction.map(preview.get("extraction"));
            try {
                ExamExtraction.selectParts(extraction, parts);
            } catch (IllegalArgumentException ex) {
                throw UploadErrors.badRequest(
                    "invalid_preview_selection",
                    "Select valid parts and question groups in the preview."
                );
            }
            preview.put("extraction", extraction);
        }
        repository.materialize(upload, preview);
        TransactionSynchronizationManager.registerSynchronization(
            new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    try {
                        files.deletePreview(userId, uploadId);
                    } catch (IOException ignored) {
                    }
                }
            }
        );
    }

    @Transactional
    public void retry(String userId, String uploadId, boolean previewRetry) throws IOException {
        requireId(uploadId, "Document not found.");
        String attemptId = UUID.randomUUID().toString();
        if (!repository.requeue(userId, uploadId, attemptId, previewRetry))
            throw UploadErrors.conflict(
                "retry_not_available",
                previewRetry
                    ? "The preview is no longer awaiting confirmation."
                    : "You can only retry the analysis if it failed."
            );
        files.deletePreview(userId, uploadId);
        enqueueAfterCommit(uploadId, attemptId);
    }

    @Transactional
    public Map<String, Object> bulkApprove(String userId, String uploadId) {
        requireId(uploadId, "Document not found.");
        if (lockOwned(userId, uploadId).getPreviewPending() == 1) {
            throw UploadErrors.conflict(
                "bulk_approval_unavailable",
                "The preview is awaiting confirmation or the document is unavailable."
            );
        }
        var rows = repository.pendingItems(uploadId);
        int approved = 0;
        int skipped = 0;
        for (var row : rows) {
            if (ItemReview.approvalIssue(
                row.getPrompt(),
                parseList(row.getOptionsJson()),
                row.getAnswerText(),
                row.getSkill(),
                row.getTaskType()
            ) != null) {
                skipped++;
            } else {
                row.approve();
                approved++;
            }
        }
        repository.updateStatus(uploadId);
        String notice = approved == 1 ? "1 question approved." : approved + " questions approved.";
        if (skipped > 0) {
            notice += skipped == 1
                ? " 1 question still needs review."
                : " " + skipped + " questions still need review.";
        } else if (approved == 0) {
            notice = "No questions are waiting for approval.";
        }
        return Map.of("approved", approved, "skipped", skipped, "notice", notice);
    }

    @Transactional
    public void addManualItem(String userId, String uploadId) {
        requireId(uploadId, "Document not found.");
        repository.addManualItem(lockOwned(userId, uploadId));
    }
    @Transactional
    public Map<String, String> reviewItem(String userId, String itemId, ReviewItem body) {
        requireId(itemId, "Question not found.");
        var item = repository.findOwnedItem(userId, itemId)
            .orElseThrow(
                () -> UploadErrors.notFound(
                    "item_not_found",
                    "We couldn't find this question in your account."
                )
            );
        boolean approve = "approve".equals(body.action());
        ItemReview review = ItemReview.create(
            body.number() == null ? item.getNumber() : body.number(),
            body.prompt(),
            body.options(),
            body.answer(),
            body.skill(),
            body.taskType(),
            approve
        );
        repository.saveReview(item, review);
        repository.updateStatus(item.getUploadId());
        return Map.of(
            "uploadId",
            item.getUploadId(),
            "notice",
            approve
                ? "Question approved and ready for practice."
                : "Changes saved. This question still needs review."
        );
    }

    private Upload ownerUpload(String userId, String id) {
        return repository.findOwned(userId, id).orElseThrow(UploadService::missingUpload);
    }

    private Upload lockOwned(String userId, String id) {
        return repository.lockOwned(userId, id).orElseThrow(UploadService::missingUpload);
    }

    private void validatePreview(Map<String, Object> preview) {
        if (!string(preview.get("provider")).matches("(?i)^[a-z][a-z0-9._-]{0,63}$") ||
            string(preview.get("model")).isBlank() ||
            !ExamExtraction.VERSION.equals(preview.get("analysis_version"))) {
            throw new IllegalArgumentException("invalid preview metadata");
        }
        Map<String, Object> extraction = ExamExtraction.map(preview.get("extraction"));
        ExamExtraction.validateExtraction(extraction);
    }
    private static String sha256(byte[] bytes) {
        try {
            return java.util.HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(bytes)
            );
        } catch (java.security.NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
    private List<?> parseList(Object value) {
        try {
            return json.readValue(string(value), new TypeReference<List<?>>() {
            });
        } catch (RuntimeException ex) {
            return List.of();
        }
    }
    private static String string(Object value) {
        return value == null ? "" : String.valueOf(value);
    }
    private static void requireId(String id, String message) {
        if (id == null || !id.matches(ID_PATTERN))
            throw UploadErrors.notFound(
                "invalid_id",
                message
            );
    }

    private void enqueueAfterCommit(String uploadId, String attemptId) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        queue.enqueue(uploadId, attemptId);
                    }
                }
            );
        } else {
            queue.enqueue(uploadId, attemptId);
        }
    }

    private static DomainException missingUpload() {
        return UploadErrors.notFound(
            "upload_not_found",
            "We couldn't find this document in your account."
        );
    }
}
