package studywell.uploads.domain.model;

import static studywell.shared.model.QuestionMetadata.SKILLS;
import static studywell.shared.model.QuestionMetadata.TASK_TYPES;
import static studywell.shared.model.QuestionMetadata.answerKey;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import studywell.uploads.domain.exception.UploadErrors;

public record ItemReview(
    String number,
    String prompt,
    List<Map<String, String>> options,
    String answer,
    String skill,
    String type,
    boolean approve
) {

    public static ItemReview create(
        String number,
        String prompt,
        String optionsText,
        String answer,
        String skill,
        String type,
        boolean approve
    ) {
        skill = skill == null ? "unknown" : skill;
        type = type == null ? "unknown" : type;
        if (!SKILLS.contains(skill) || !TASK_TYPES.contains(type))
            throw UploadErrors.badRequest(
                "invalid_metadata",
                "Select a skill and question type from the list."
            );
        prompt = string(prompt).trim();
        if (prompt.isEmpty())
            throw UploadErrors.badRequest(
                "empty_prompt",
                "Enter the question before saving."
            );
        var options = parseOptionLines(string(optionsText));
        answer = string(answer).trim();
        String issue = approvalIssue(prompt, options, answer, skill, type);
        if (approve && issue != null)
            throw UploadErrors.badRequest(issue, issueMessage(issue));
        return new ItemReview(
            number.substring(0, Math.min(20, number.length())),
            prompt.substring(0, Math.min(4000, prompt.length())),
            options,
            answer.isEmpty() ? null : answer.substring(0, Math.min(200, answer.length())),
            skill,
            type,
            approve
        );
    }
    private static List<Map<String, String>> parseOptionLines(String value) {
        List<Map<String, String>> options = new ArrayList<>();
        for (String line : value.split("\\r?\\n")) {
            java.util.regex.Matcher matcher = java.util.regex.Pattern.compile(
                "^\\s*([A-H]|TRUE|FALSE|YES|NO|NOT GIVEN)\\s*[.)\\]:-]\\s*(.*?)\\s*$",
                java.util.regex.Pattern.CASE_INSENSITIVE
            ).matcher(line);
            if (matcher.matches())
                options.add(
                    Map.of(
                        "key",
                        matcher.group(1).toUpperCase(),
                        "text",
                        matcher.group(2).substring(0, Math.min(1000, matcher.group(2).length()))
                    )
                );
            else if (!line.isBlank() && !options.isEmpty()) {
                Map<String, String> last = options.removeLast();
                String text = last.get("text") + " " + line.trim();
                options.add(
                    Map.of(
                        "key",
                        last.get("key"),
                        "text",
                        text.substring(0, Math.min(1000, text.length()))
                    )
                );
            }
        }
        return options;
    }

    public static String approvalIssue(
        String prompt,
        List<?> options,
        String answer,
        String skill,
        String taskType
    ) {
        if (prompt == null || prompt.isBlank())
            return "empty_prompt";
        if (!SKILLS.contains(skill) || !TASK_TYPES.contains(taskType))
            return "invalid_metadata";
        if ("unknown".equals(skill) || "unknown".equals(taskType))
            return "missing_metadata";
        if (!List.of("multiple_choice_single", "multiple_choice_multi").contains(taskType))
            return null;
        List<String> keys = options
            .stream()
            .filter(Map.class::isInstance)
            .map(Map.class::cast)
            .map(value -> string(value.get("key")))
            .toList();
        if (keys.size() < 2 || keys.stream().distinct().count() != keys.size()) {
            return "invalid_options";
        }
        java.util.regex.Matcher match = java.util.regex.Pattern.compile(
            "^\\s*([A-H](?:\\s*[,/&]\\s*[A-H])*)\\s*$",
            java.util.regex.Pattern.CASE_INSENSITIVE
        ).matcher(answerKey(taskType, string(answer).trim()));
        if (match.matches()) {
            for (String key : match.group(1).split("\\s*[,/&]\\s*")) {
                if (!keys.contains(key.toUpperCase()))
                    return "invalid_answer_key";
            }
        }
        return null;
    }

    private static String issueMessage(String issue) {
        return switch (issue) {
            case "missing_metadata" -> "Select a skill and question type before approving.";
            case "invalid_options" -> "Multiple-choice questions need at least " +
                "two options with distinct labels.";
            case "invalid_answer_key" -> "Use only the listed option letters in the answer key.";
            case "empty_prompt" -> "Enter the question before approving.";
            default -> "Select a skill and question type from the list.";
        };
    }
    private static String string(Object value) {
        return value == null ? "" : String.valueOf(value);
    }
}
