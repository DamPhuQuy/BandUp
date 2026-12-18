package studywell.practice.integration;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

import studywell.JpaIntegrationTest;
import studywell.bootstrap.GlobalErrorHandler;
import studywell.practice.application.dto.PracticeView.Item;
import studywell.practice.application.service.PracticeService;
import studywell.practice.infrastructure.web.PracticeController;
import studywell.shared.exception.DomainException;

class PracticeServiceTest extends JpaIntegrationTest {
    private static final String UPLOAD = "00000000-0000-4000-8000-000000000001";
    private static final String OTHER_UPLOAD = "00000000-0000-4000-8000-000000000002";
    private static final String ITEM = "00000000-0000-4000-8000-000000000011";
    private static final String UNAPPROVED = "00000000-0000-4000-8000-000000000012";
    private static final String OTHER_ITEM = "00000000-0000-4000-8000-000000000013";

    @Autowired
    private TransactionTemplate transactions;
    @Autowired
    private PracticeService practice;

    @BeforeEach
    void setUp() {
        seedOwner(OWNER, UPLOAD, ITEM, "approved");
        seedOwner(OTHER, OTHER_UPLOAD, OTHER_ITEM, "approved");
        seedItem(UPLOAD, UNAPPROVED, "needs_review");
    }

    @Test
    void onlyUsesApprovedItemsOwnedByTheAuthenticatedUser() {
        var uploads = practice.options(OWNER).uploads();
        assertEquals(1, uploads.size());
        assertEquals(UPLOAD, uploads.getFirst().id());
        assertEquals(1, uploads.getFirst().item_count());

        DomainException foreignUpload = assertThrows(
            DomainException.class,
            () -> practice.start(OWNER, OTHER_UPLOAD, "reading", "short_answer")
        );
        assertEquals(DomainException.Kind.CONFLICT, foreignUpload.kind());
        assertEquals(
            0,
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM practice_sessions",
                Integer.class
            )
        );

        String sessionId = practice.start(
            OWNER,
            UPLOAD,
            "reading",
            "short_answer"
        ).sessionId();
        assertThrows(DomainException.class, () -> practice.get(OTHER, sessionId));
        var data = practice.get(OWNER, sessionId);
        assertEquals(List.of(ITEM), data.items().stream().map(Item::id).toList());
        var json = new JsonMapper().valueToTree(data);
        assertFalse(json.get("items").get(0).has("answer_text"));
        assertTrue(json.get("session").has("exam_title"));
        assertEquals(
            "Chính xác. Câu trả lời đã được lưu.",
            practice.submit(OWNER, sessionId, ITEM, "a").notice()
        );
        assertEquals(
            1,
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM attempts WHERE session_id=?",
                Integer.class,
                sessionId
            )
        );

        var historyRows = practice.history(OWNER).rows();
        assertEquals(1, historyRows.size());
        var row = historyRows.getFirst();
        assertEquals("complete", row.status());
        assertEquals(1, row.answered());
        assertEquals(1, row.correct());
        assertEquals(1, row.scored());
        assertTrue(practice.history(OTHER).rows().isEmpty());
    }

    @Test
    void rollingBackSubmissionRestoresTheQuestionAndRemovesTheAttempt() {
        String id = practice.start(OWNER, UPLOAD, "reading", "short_answer").sessionId();
        transactions.executeWithoutResult(status -> {
            var data = practice.submit(OWNER, id, ITEM, "A").data();
            assertEquals("complete", data.session().status());
            assertEquals(1, data.attempts().size());
            status.setRollbackOnly();
        });
        var restored = practice.get(OWNER, id);
        assertTrue(restored.attempts().isEmpty());
        assertEquals(0, restored.session().current_index());
        assertEquals("in_progress", restored.session().status());
    }

    @Test
    void concurrentSubmissionsCannotOverwriteTheFirstAttempt() throws Exception {
        String id = practice.start(OWNER, UPLOAD, "reading", "short_answer").sessionId();
        try (var executor = Executors.newSingleThreadExecutor()) {
            Future<DomainException> duplicate = transactions.execute(status -> {
                practice.submit(OWNER, id, ITEM, "A");
                int winner = jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class);
                var waiting = executor.submit(
                    () -> assertThrows(
                        DomainException.class,
                        () -> practice.submit(OWNER, id, ITEM, "B")
                    )
                );
                // Hold the first transaction open until PostgreSQL confirms the second is blocked.
                await().until(
                    () -> jdbc.queryForObject(
                        "SELECT EXISTS (SELECT FROM pg_stat_activity " +
                            "WHERE ? = ANY(pg_blocking_pids(pid)))",
                        Boolean.class,
                        winner
                    )
                );
                return waiting;
            });
            assertEquals("session_not_available", duplicate.get(5, TimeUnit.SECONDS).code());
        }
        assertEquals(
            "A",
            jdbc.queryForObject(
                "SELECT submitted_answer FROM attempts WHERE session_id=?",
                String.class,
                id
            )
        );
        assertEquals(
            1,
            jdbc.queryForObject(
                "SELECT current_index FROM practice_sessions WHERE id=?",
                Integer.class,
                id
            )
        );
    }

    @Test
    void malformedAnswersLeaveTheQuestionAvailable() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new PracticeController(practice))
            .setControllerAdvice(new GlobalErrorHandler()).build();
        for (String valid : List.of("\"answers\":[\"A\",\"B\"]", "\"answer\":\"A,B\"")) {
            String id = practice.start(OWNER, UPLOAD, "reading", "short_answer").sessionId();
            String url = "/api/practice/session/" + id + "/answer";
            String prefix = "{\"item_id\":\"" + ITEM + "\",";
            for (String invalid : List.of(
                "\"answers\":[null,null]",
                "\"answers\":[\"A\",1]",
                "\"answers\":[]",
                "\"answers\":[\"A\",null]",
                "\"answers\":[{},[]]",
                "\"answers\":[\" \",\"A\"]",
                "\"answer\":false",
                "\"answer\":\",\""
            )) {
                mvc.perform(
                    post(url).principal(() -> OWNER).contentType("application/json")
                        .content(prefix + invalid + "}")
                ).andExpect(status().isBadRequest());
            }
            assertEquals(
                0,
                jdbc.queryForObject(
                    "SELECT COUNT(*) FROM attempts WHERE session_id=?",
                    Integer.class,
                    id
                )
            );
            assertEquals(
                0,
                jdbc.queryForObject(
                    "SELECT current_index FROM practice_sessions WHERE id=?",
                    Integer.class,
                    id
                )
            );
            mvc.perform(
                post(url).principal(() -> OWNER).contentType("application/json")
                    .content(prefix + valid + "}")
            ).andExpect(status().isOk());
            assertEquals(
                "A,B",
                jdbc.queryForObject(
                    "SELECT submitted_answer FROM attempts WHERE session_id=?",
                    String.class,
                    id
                )
            );
        }
    }

    private void seedOwner(String userId, String uploadId, String itemId, String reviewStatus) {
        jdbc.update(
            "INSERT INTO users(id,email,display_name,password_hash,created_at) "
                + "VALUES(?,?,?,?,?)",
            userId,
            userId + "@example.com",
            userId,
            "x",
            "now"
        );
        jdbc.update(
            "INSERT INTO uploads(id,user_id,original_name,display_title,stored_path,"
                + "media_type,size_bytes,sha256,status,created_at,updated_at) "
                + "VALUES(?,?,?,?,?,?,?,?, 'complete','now','now')",
            uploadId,
            userId,
            "exam.pdf",
            "Exam",
            userId + "/exam.pdf",
            "application/pdf",
            1,
            "sha256"
        );
        String stimulusId = java.util.UUID.randomUUID().toString();
        String itemSetId = java.util.UUID.randomUUID().toString();
        jdbc.update(
            "INSERT INTO stimuli(id,upload_id,position,kind,title,content,source_ref_json) "
                + "VALUES(?,?,0,'passage','Text','Text','{}')",
            stimulusId,
            uploadId
        );
        jdbc.update(
            "INSERT INTO item_sets(id,upload_id,stimulus_id,position,instructions,"
                + "source_ref_json) VALUES(?,?,?,0,'','{}')",
            itemSetId,
            uploadId,
            stimulusId
        );
        insertItem(itemId, uploadId, itemSetId, reviewStatus, 0);
    }

    private void seedItem(String uploadId, String itemId, String reviewStatus) {
        String itemSetId = jdbc.queryForObject(
            "SELECT id FROM item_sets WHERE upload_id=?",
            String.class,
            uploadId
        );
        insertItem(itemId, uploadId, itemSetId, reviewStatus, 1);
    }

    private void insertItem(
        String itemId,
        String uploadId,
        String itemSetId,
        String reviewStatus,
        int position
    ) {
        jdbc.update(
            "INSERT INTO items(id,upload_id,item_set_id,number,position,prompt,"
                + "options_json,"
                + "answer_text,skill,task_type,review_status,source_ref_json) "
                + "VALUES(?,?,?,'1',?,'Question','[]','A','reading','short_answer',?,'{}')",
            itemId,
            uploadId,
            itemSetId,
            position,
            reviewStatus
        );
    }
}
