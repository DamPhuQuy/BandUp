package studywell.uploads.domain.model;

import static studywell.shared.model.QuestionMetadata.MAX_QUESTIONS;
import static studywell.shared.model.QuestionMetadata.SKILLS;
import static studywell.shared.model.QuestionMetadata.TASK_TYPES;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class ExamExtraction {
    private ExamExtraction() {
    }
    public static final String VERSION = "llm-exam-schema-v1";
    public static void validateExtraction(Map<String, Object> root) {
        if (!root.keySet().equals(java.util.Set.of("document_title", "warnings", "stimuli"))) {
            throw new IllegalArgumentException("shape");
        }
        text(root.get("document_title"), 200);
        List<?> warnings = list(root.get("warnings"));
        if (warnings.size() > 100)
            throw new IllegalArgumentException("warnings");
        warnings.forEach(value -> text(value, 1000));
        List<?> stimuli = list(root.get("stimuli"));
        if (stimuli.size() > 300)
            throw new IllegalArgumentException("stimuli");
        int itemCount = 0;
        for (Object value : stimuli) {
            Map<String, Object> stimulus = shape(
                value,
                Set.of("kind", "title", "content", "source_ref", "groups")
            );
            choice(stimulus.get("kind"), List.of("instructions", "other", "passage", "transcript"));
            text(stimulus.get("title"), 200);
            text(stimulus.get("content"), 250_000);
            source(stimulus.get("source_ref"));
            List<?> groups = list(stimulus.get("groups"));
            if (groups.size() > 300)
                throw new IllegalArgumentException("groups");
            for (Object groupValue : groups) {
                Map<String, Object> group = shape(
                    groupValue,
                    Set.of("instructions", "skill", "task_type", "source_ref", "questions")
                );
                text(group.get("instructions"), 4000);
                choice(group.get("skill"), SKILLS);
                choice(group.get("task_type"), TASK_TYPES);
                source(group.get("source_ref"));
                List<?> questions = list(group.get("questions"));
                if (questions.size() > 500 || (itemCount += questions.size()) > MAX_QUESTIONS) {
                    throw new IllegalArgumentException("questions");
                }
                for (Object questionValue : questions) {
                    Map<String, Object> question = shape(
                        questionValue,
                        Set.of(
                            "number",
                            "prompt",
                            "options",
                            "answer_text",
                            "source_ref",
                            "answer_source_ref"
                        )
                    );
                    text(question.get("number"), 20);
                    text(question.get("prompt"), 4000);
                    text(question.get("answer_text"), 200);
                    source(question.get("source_ref"));
                    source(question.get("answer_source_ref"));
                    List<?> options = list(question.get("options"));
                    if (options.size() > 12)
                        throw new IllegalArgumentException("options");
                    for (Object optionValue : options) {
                        Map<String, Object> option = shape(optionValue, Set.of("key", "text"));
                        text(option.get("key"), 20);
                        text(option.get("text"), 1000);
                    }
                }
            }
        }
    }

    public static void selectParts(Map<String, Object> extraction, List<?> parts) {
        var stimuli = list(extraction.get("stimuli"));
        if (parts.isEmpty() || parts.size() > stimuli.size())
            throw new IllegalArgumentException("parts");
        var selected = new ArrayList<Map<String, Object>>();
        var seen = new HashSet<Integer>();
        for (Object value : parts) {
            var part = map(value);
            if (!Set.of("index", "title", "group_indices").containsAll(part.keySet()))
                throw new IllegalArgumentException("part");
            var stimulus = map(selectedAt(stimuli, part.get("index"), seen));
            if (part.containsKey("title")) {
                text(part.get("title"), 120);
                String title = ((String) part.get("title")).strip();
                if (title.isBlank() || title.indexOf(0) >= 0)
                    throw new IllegalArgumentException("title");
                stimulus.put("title", title);
            } else if (((String) stimulus.get("title")).isBlank()) {
                stimulus.put("title", "Part " + ((int) part.get("index") + 1));
            }
            var groups = list(stimulus.get("groups"));
            if (part.containsKey("group_indices")) {
                var indices = list(part.get("group_indices"));
                var used = new HashSet<Integer>();
                var chosen = new ArrayList<>();
                for (Object index : indices)
                    chosen.add(selectedAt(groups, index, used));
                groups = chosen;
                stimulus.put("groups", groups);
            }
            if (groups.stream().allMatch(g -> list(map(g).get("questions")).isEmpty()))
                throw new IllegalArgumentException("no questions");
            selected.add(stimulus);
        }
        extraction.put("stimuli", selected);
    }

    private static Object selectedAt(List<?> values, Object index, Set<Integer> seen) {
        if (!(index instanceof Integer i) || i < 0 || i >= values.size() || !seen.add(i))
            throw new IllegalArgumentException("index");
        return values.get(i);
    }

    private static void source(Object value) {
        Map<String, Object> ref = shape(value, Set.of("page", "line", "excerpt"));
        text(ref.get("page"), 100);
        text(ref.get("line"), 100);
        text(ref.get("excerpt"), 500);
    }

    private static Map<String, Object> shape(Object value, Set<String> keys) {
        Map<String, Object> map = map(value);
        if (!map.keySet().equals(keys))
            throw new IllegalArgumentException("shape");
        return map;
    }

    private static void text(Object value, int max) {
        if (!(value instanceof String text) || text.length() > max) {
            throw new IllegalArgumentException("string");
        }
    }

    private static void choice(Object value, List<String> choices) {
        if (!(value instanceof String text) || !choices.contains(text)) {
            throw new IllegalArgumentException("enum");
        }
    }

    public static Map<String, Object> map(Object value) {
        if (!(value instanceof Map<?, ?> raw))
            throw new IllegalArgumentException("invalid object");
        Map<String, Object> result = new HashMap<>();
        raw.forEach((key, item) -> result.put(String.valueOf(key), item));
        return result;
    }

    public static List<?> list(Object value) {
        if (!(value instanceof List<?> result))
            throw new IllegalArgumentException("invalid array");
        return result;
    }

}
