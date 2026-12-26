# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Studywell is for people who study English independently using their own materials. This includes learners preparing for IELTS. A learner may bring a single reading passage, a full exam, or several documents they want to use together.

## Product Purpose

Three outcomes have equal priority.

- Learners can turn a document into questions they trust by checking and correcting the extraction.
- They can quickly start a session with the part, skill, or question type they want to practice.
- They can combine parts from different documents into a custom exam and track results across sessions.

## Positioning

The learner builds a private practice library from material they already have. AI prepares a preview. The learner decides what to keep and which questions are ready. Once reviewed, the same passage can serve a short drill or form part of a longer exam without another upload.

## Operating Context

1. **Library.** Upload a PDF, DOCX, PNG, or JPEG. Give consent for AI analysis and follow the document status while it runs.
2. **Preview.** Check the extracted parts and question groups against the original. Select what to import, rename parts if needed, and confirm the selection.
3. **Review.** Check the wording, choices, and answer key. Correct mistakes or add missing questions. Approve questions individually or approve eligible questions in bulk.
4. **Practice.** Choose a single part, an entire document, or a question type filtered by skill. For a custom exam, select and order parts from the library. Keep the source passage available while answering.
5. **History.** Review each session's saved answer count and results. Use them to decide what to practice next.

## Capabilities and Constraints

- Original files and previews belong to the account that uploaded them. Explain which content goes to AI providers before asking for consent. Retries can send the content again.
- Selecting parts limits what gets imported. The provider has already processed the document by then.
- Confirming a preview creates questions for review. Only approved questions from completed documents can enter a new session.
- When an answer key is missing, save the response and exclude it from the score. Count only scored answers in the denominator. Studywell does not estimate IELTS bands or rate difficulty.
- Deleting a source removes sessions that use its questions and makes linked exams unavailable. Deleting a custom exam preserves the sources and sessions.

## Brand Commitments

Use **Studywell** as the product name. Write instructions, button labels, and messages in short, plain English. Use consistent verbs for different decisions. **Confirm** saves the selected material for review. **Approve** makes a question eligible for practice.

## Evidence on Hand

- [Product guide](README.md) and [technical blueprint](docs/blueprint.md) describe the workflow and data ownership.
- [Import selection tests](frontend/tests/selection.test.mjs) cover full and partial imports.
- [Upload and practice integration test](backend/src/test/java/studywell/uploads/infrastructure/web/UploadSuccessPathHttpIntegrationTest.java) exercises consent, review, practice, and account boundaries.
- [Session results](frontend/src/features/practice/components/completion-card.tsx) and [history](frontend/src/features/practice/history-page.tsx) distinguish saved answers from scored answers.

## Product Principles

1. **Keep learners in control of their material.** Let them check the original, fix mistakes, and decide what enters practice.
2. **Make focused practice quick to start.** Let a returning learner go straight to the relevant part or question type in their library.
3. **Make reviewed material reusable.** Preserve the relationship between a passage and its questions when learners combine or reorder parts.
4. **Make results easy to interpret.** Show what was saved, what was scored, and what the learner got right.

## Accessibility & Inclusion

Learners use English to navigate while they are still learning it. Use familiar words and explain how to recover from errors. Keep explicit form labels, accessible names for exam controls, and text announcements for errors and status changes.
