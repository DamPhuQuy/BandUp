package studywell.practice.infrastructure.web;

import java.security.Principal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

import studywell.practice.application.dto.PracticeView;
import studywell.practice.application.dto.PracticeView.History;
import studywell.practice.application.dto.PracticeView.Options;
import studywell.practice.application.dto.PracticeView.Started;
import studywell.practice.application.dto.PracticeView.Submission;
import studywell.practice.application.usecase.PracticeUseCase;

@SecurityRequirement(name = "bearer")
@RestController
@RequestMapping("/api")
public class PracticeController {
    private final PracticeUseCase practice;

    public PracticeController(PracticeUseCase practice) {
        this.practice = practice;
    }

    @GetMapping("/practice/options")
    public Options options(Principal principal) {
        return practice.options(principal.getName());
    }

    @PostMapping("/practice/start")
    @ResponseStatus(HttpStatus.CREATED)
    public Started start(
        Principal principal,
        @RequestBody
        StartRequest body
    ) {
        return practice
            .start(principal.getName(), body.upload_id(), body.skill(), body.task_type());
    }

    @GetMapping("/practice/session/{id}")
    public PracticeView get(
        Principal principal,
        @PathVariable
        String id
    ) {
        return practice.get(principal.getName(), id);
    }

    @PostMapping("/practice/session/{id}/answer")
    public Submission submit(
        Principal principal,
        @PathVariable
        String id,
        @Valid
        @RequestBody
        AnswerRequest body
    ) {
        return practice.submit(principal.getName(), id, body.item_id(), body.value());
    }

    @GetMapping("/history")
    public History history(Principal principal) {
        return practice.history(principal.getName());
    }

    public record StartRequest(String upload_id, String skill, String task_type) {
    }

    public record AnswerRequest(
        String item_id,
        @JsonDeserialize(using = StrictAnswer.class)
        String answer,
        @JsonDeserialize(contentUsing = StrictAnswer.class)
        @Size(min = 1)
        List<@NotNull @Pattern(regexp = "(?sU).*[^,\\s].*") String> answers
    ) {
        String value() {
            return answers == null ? answer : String.join(",", answers);
        }
    }

    public static class StrictAnswer extends ValueDeserializer<String> {
        @Override
        public String deserialize(JsonParser parser, DeserializationContext context) {
            if (parser.currentToken() != JsonToken.VALUE_STRING) {
                return context.reportInputMismatch(String.class, "Expected an answer string");
            }
            return parser.getString();
        }
    }
}
