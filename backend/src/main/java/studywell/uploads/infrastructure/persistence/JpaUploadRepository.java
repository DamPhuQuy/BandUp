package studywell.uploads.infrastructure.persistence;

import static studywell.uploads.domain.model.ExamExtraction.map;

import java.math.BigInteger;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.EntityManager;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import studywell.uploads.application.dto.UploadView;
import studywell.uploads.application.port.UploadRepository;
import studywell.uploads.domain.model.ExamExtraction;
import studywell.uploads.domain.model.ExamItem;
import studywell.uploads.domain.model.ItemReview;
import studywell.uploads.domain.model.ItemSet;
import studywell.uploads.domain.model.Stimulus;
import studywell.uploads.domain.model.Upload;

@Repository
@RequiredArgsConstructor
public class JpaUploadRepository implements UploadRepository {
    private final EntityManager entities;
    private final UploadJpaRepository uploads;
    private final ExamItemRepository items;
    private final ObjectMapper json;

    @Override
    public List<UploadView> list(String userId) {
        return entities.createQuery("""
            select u, count(i.id), count(i.id) filter (where i.reviewStatus = 'approved')
            from Upload u left join ExamItem i on i.uploadId = u.id
            where u.userId = :userId group by u.id order by u.createdAt desc
            """, UploadView.class).setParameter("userId", userId).getResultList();
    }

    @Override
    public void insert(Upload upload) {
        entities.persist(upload);
        uploads.flush();
    }

    @Override
    public Optional<Upload> findOwned(String userId, String id) {
        return uploads.findByIdAndUserId(id, userId);
    }

    @Override
    public Optional<Upload> lockOwned(String userId, String id) {
        return uploads.lockOwned(id, userId);
    }

    @Override
    @Transactional
    public void delete(String userId, String uploadId) {
        if (uploads.lockOwned(uploadId, userId).isEmpty())
            return;
        // Composite sessions have no single upload FK. Losing some items would break their cursor.
        entities.createQuery("""
            delete from PracticeSession s where s.userId = :user and s.uploadId is null
            and s.id in (select si.key.sessionId from SessionItem si
                join ExamItem i on i.id = si.key.itemId where i.uploadId = :id)
            """).setParameter("user", userId).setParameter("id", uploadId).executeUpdate();
        uploads.deleteOwned(uploadId, userId);
    }

    @Override
    public List<UploadView.Stimulus> stimuli(String uploadId) {
        return entities.createQuery("""
            select s.id, s.uploadId, s.position, s.kind, s.title, s.content, s.sourceRefJson
            from Stimulus s where s.uploadId = :id order by s.position
            """, UploadView.Stimulus.class).setParameter("id", uploadId).getResultList();
    }

    @Override
    public List<UploadView.ItemSet> itemSets(String uploadId) {
        return entities.createQuery("""
            select g.id, g.uploadId, g.stimulusId, g.position, g.instructions, g.sourceRefJson
            from ItemSet g where g.uploadId = :id order by g.position
            """, UploadView.ItemSet.class).setParameter("id", uploadId).getResultList();
    }

    @Override
    public List<UploadView.Item> items(String uploadId) {
        return entities.createQuery("""
            select i.id, i.uploadId, i.itemSetId, i.number, i.position, i.prompt, i.optionsJson,
                i.answerText, i.skill, i.taskType, i.reviewStatus, i.sourceRefJson
            from ExamItem i where i.uploadId = :id order by i.position
            """, UploadView.Item.class).setParameter("id", uploadId).getResultList();
    }

    @Override
    public void materialize(Upload upload, Map<String, Object> preview) {
        String uploadId = upload.getId();
        Map<String, Object> extraction = map(preview.get("extraction"));
        uploads.clearStimuli(uploadId);
        int setPosition = 0;
        int itemPosition = 0;
        List<?> stimuli = ExamExtraction.list(extraction.get("stimuli"));
        for (int si = 0; si < stimuli.size(); si++) {
            Map<String, Object> stimulus = map(stimuli.get(si));
            String stimulusId = UUID.randomUUID().toString();
            entities.persist(
                new Stimulus(
                    stimulusId,
                    uploadId,
                    si,
                    (String) stimulus.get("kind"),
                    (String) stimulus.get("title"),
                    (String) stimulus.get("content"),
                    write(stimulus.get("source_ref"))
                )
            );
            for (Object groupValue : ExamExtraction.list(stimulus.get("groups"))) {
                Map<String, Object> group = map(groupValue);
                String setId = UUID.randomUUID().toString();
                entities.persist(
                    new ItemSet(
                        setId,
                        uploadId,
                        stimulusId,
                        setPosition++,
                        (String) group.get("instructions"),
                        write(group.get("source_ref"))
                    )
                );
                for (Object questionValue : ExamExtraction.list(group.get("questions"))) {
                    Map<String, Object> question = map(questionValue);
                    Map<String, Object> refs = Map.of(
                        "question",
                        question.get("source_ref"),
                        "answer",
                        question.get("answer_source_ref")
                    );
                    entities.persist(
                        new ExamItem(
                            UUID.randomUUID().toString(),
                            uploadId,
                            setId,
                            (String) question.get("number"),
                            itemPosition++,
                            (String) question.get("prompt"),
                            write(question.get("options")),
                            blankToNull(question.get("answer_text")),
                            (String) group.get("skill"),
                            (String) group.get("task_type"),
                            "needs_review",
                            write(refs)
                        )
                    );
                }
            }
        }
        upload.ready(preview.get("provider") + ":" + preview.get("model"), false);
    }

    @Override
    public boolean requeue(String userId, String uploadId, String attemptId, boolean previewRetry) {
        var upload = lockOwned(userId, uploadId);
        if (upload.isEmpty() || !upload.get().requeue(attemptId, previewRetry))
            return false;
        if (!previewRetry)
            uploads.clearStimuli(uploadId);
        return true;
    }

    @Override
    public List<ExamItem> pendingItems(String uploadId) {
        return items.findByUploadIdAndReviewStatusOrderByPosition(uploadId, "needs_review");
    }

    @Override
    public void addManualItem(Upload upload) {
        String id = upload.getId();
        String stimulusId = entities.createQuery("""
            select s.id from Stimulus s where s.uploadId = :id order by s.position
            """, String.class).setParameter("id", id).setMaxResults(1).getSingleResultOrNull();
        if (stimulusId == null) {
            stimulusId = UUID.randomUUID().toString();
            entities.persist(
                new Stimulus(
                    stimulusId,
                    id,
                    0,
                    "document_section",
                    "Uploaded content",
                    "",
                    "{}"
                )
            );
        }
        String setId = entities.createQuery("""
            select g.id from ItemSet g where g.stimulusId = :id order by g.position
            """, String.class).setParameter("id", stimulusId).setMaxResults(1)
            .getSingleResultOrNull();
        if (setId == null) {
            int position = entities.createQuery("""
                select coalesce(max(g.position), -1) + 1 from ItemSet g where g.uploadId = :id
                """, Integer.class).setParameter("id", id).getSingleResult();
            setId = UUID.randomUUID().toString();
            entities.persist(new ItemSet(setId, id, stimulusId, position, "", "{}"));
        }
        String number = items.numbers(id).stream().filter(value -> value.matches("[0-9]+"))
            .map(BigInteger::new).max(BigInteger::compareTo).orElse(BigInteger.ZERO)
            .add(BigInteger.ONE).toString();
        entities.persist(
            new ExamItem(
                UUID.randomUUID().toString(),
                id,
                setId,
                number,
                items.nextPosition(id),
                "",
                "[]",
                null,
                "unknown",
                "unknown",
                "needs_review",
                "{}"
            )
        );
        upload.reviewed(false);
    }

    @Override
    public Optional<ExamItem> findOwnedItem(String userId, String itemId) {
        return uploads.lockForItem(userId, itemId).flatMap(upload -> items.findById(itemId));
    }

    @Override
    public void saveReview(ExamItem item, ItemReview review) {
        item.review(review, write(review.options()));
    }

    @Override
    public void updateStatus(String uploadId) {
        uploads.getReferenceById(uploadId).reviewed(items.allApproved(uploadId));
    }
    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (RuntimeException ex) {
            throw new IllegalArgumentException("invalid JSON value", ex);
        }
    }
    private static String string(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static String blankToNull(Object value) {
        String text = string(value).trim();
        return text.isEmpty() ? null : text;
    }
}
