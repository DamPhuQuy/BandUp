package studywell.exams.infrastructure.web;

import java.security.Principal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import studywell.exams.application.dto.ExamLibrary;
import studywell.exams.application.usecase.ExamUseCase;

@SecurityRequirement(name = "bearer")
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/exams")
public class ExamController {
    private final ExamUseCase exams;

    @GetMapping
    public ExamLibrary library(Principal principal) {
        return exams.library(principal.getName());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ExamLibrary.Created create(
        Principal principal,
        @Valid
        @RequestBody
        CreateRequest body
    ) {
        return exams.create(principal.getName(), body.title(), body.stimulus_ids());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
        Principal principal,
        @PathVariable
        String id
    ) {
        exams.delete(principal.getName(), id);
    }

    public record CreateRequest(
        @NotBlank
        @Size(max = 120)
        @Pattern(regexp = "[^\\x00]+")
        String title,
        @NotNull
        @Size(min = 1, max = 300)
        List<@NotBlank @Pattern(regexp = "[0-9a-fA-F-]{36}") String> stimulus_ids
    ) {
    }
}
