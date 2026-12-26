import { memo, useMemo, useState } from 'react';
import { ConfirmButton, ITEM_TYPES, SKILL_NAMES, StatusBadge } from '../../../components/layout';
import type { Detail } from '../../../types/upload.types';
import type { Preview, PreviewGroup } from '../../../types/exam.types';
import { countLabel, locationNote, providerName } from '../../../utils/formatters';
import { confirmation, type PartSelection } from '../selection';
import { SourceDownloadButton } from './source-download-button';

export function PreviewView({
  detail,
  preview,
  actionPath,
  onAction,
}: {
  detail: Detail;
  preview: Preview;
  actionPath: string;
  onAction: (path: string, method?: string, body?: unknown) => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const upload = detail.upload;
  const saving = Boolean(actionPath);
  const confirmPath = `/api/uploads/${upload.id}/confirm`;
  const extraction = preview.extraction;
  const [showRaw, setShowRaw] = useState(false);
  const rawJson = useMemo(() => showRaw ? JSON.stringify(extraction, null, 2) : null, [showRaw, extraction]);
  const [selection, setSelection] = useState<PartSelection[]>(() => extraction.stimuli.map(stimulus => ({
    selected: stimulus.groups.some(group => group.questions.length > 0),
    title: '',
    groups: stimulus.groups.map(group => group.questions.length ? true : null),
  })));

  function change(index: number, patch: Partial<PartSelection>) {
    setConfirmed(false);
    setSelection(selection.map((part, i) => i === index ? { ...part, ...patch } : part));
  }

  function selectOnly(index: number) {
    setConfirmed(false);
    setSelection(selection.map((part, i) => ({
      ...part,
      selected: i === index,
      groups: i === index ? part.groups.map(keep => keep === null ? null : true) : part.groups,
    })));
  }

  const body = confirmation(selection);
  const questionCount = extraction.stimuli.reduce(
    (sum, stimulus, i) =>
      sum +
      stimulus.groups.reduce(
        (subtotal, group, j) => subtotal +
          (selection[i].selected && selection[i].groups[j] ? group.questions.length : 0),
        0,
      ),
    0,
  );

  return (
    <>
      {extraction.warnings.length ? (
        <div className="alert alert-error">
          <strong>Warnings</strong>
          <ul>
            {extraction.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <section className="detail-hero">
        <div>
          <div className="eyebrow">AI PREVIEW · QUESTIONS NOT YET SAVED</div>
          <h1>{upload.display_title || upload.original_name}</h1>
          <p>
            {upload.original_name} · {providerName(preview.provider)} /{' '}
            {preview.model} · {countLabel(questionCount, 'question')} selected
          </p>
          {extraction.document_title ? (
            <p className="muted">Detected title · {extraction.document_title}</p>
          ) : null}
        </div>
        <StatusBadge status={upload.status} />
      </section>

      <div className="detail-actions">
        <SourceDownloadButton upload={upload} />
        <ConfirmButton
          disabled={saving}
          className="button button-danger"
          message="Delete this document and its preview?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}
        >
          Delete document
        </ConfirmButton>
      </div>

      <div className="alert alert-info">
        Select the parts and question groups to save. After you confirm, review and approve the questions before you practice.
        To import anything you skip, you’ll need to upload the file again.
      </div>

      {extraction.stimuli.length ? (
        extraction.stimuli.map((stimulus, stimulusIndex) => {
          const part = selection[stimulusIndex];
          const number = stimulusIndex + 1;
          return (
            <details
              className="source-block preview-stimulus"
              open
              key={`${stimulus.title}-${stimulusIndex}`}
            >
              <summary>
                {stimulus.title || 'Untitled part'}{' '}
                <span>{stimulus.kind}</span>
              </summary>
              <div className="part-fields">
                <label className="part-check">
                  <input type="checkbox" checked={part.selected}
                    disabled={saving || part.groups.every(keep => keep === null)}
                    onChange={event => change(stimulusIndex, {
                      selected: event.currentTarget.checked,
                      groups: part.groups.some(Boolean) ? part.groups : part.groups.map(keep => keep === null ? null : true),
                    })} />
                  Save part {number}
                </label>
                {selection.length > 1 && part.groups.some(keep => keep !== null) && (
                  <button type="button" className="text-button" disabled={saving}
                    aria-label={`Select only this part · Part ${number}`}
                    onClick={() => selectOnly(stimulusIndex)}>
                    Select only this part
                  </button>
                )}
                <label>
                  Part {number} title (optional)
                  <input type="text" maxLength={120} disabled={!part.selected || saving}
                    placeholder={stimulus.title || 'e.g. Reading Passage 2'} value={part.title}
                    onChange={event => change(stimulusIndex, { title: event.currentTarget.value })} />
                </label>
              </div>
              {locationNote(stimulus.source_ref)}
              <pre>{stimulus.content || 'No content was extracted for this part.'}</pre>

              {stimulus.groups.map((group, groupIndex) => (
                <section className="preview-group" key={`${group.skill}-${groupIndex}`}>
                  <label className="part-check">
                    <input type="checkbox" checked={part.selected && !!part.groups[groupIndex]}
                      disabled={!part.selected || saving || !group.questions.length}
                      onChange={() => {
                        const groups = part.groups.map((keep, i) => i === groupIndex ? !keep : keep);
                        change(stimulusIndex, { groups, selected: groups.some(Boolean) });
                      }} />
                    Part {number}, question group {groupIndex + 1} · {countLabel(group.questions.length, 'question')} ·{' '}
                    {SKILL_NAMES[group.skill] ?? 'Unspecified'} ·{' '}
                    {ITEM_TYPES[group.task_type] ?? 'Unclassified'}
                  </label>
                  <GroupQuestions group={group} />
                </section>
              ))}
            </details>
          );
        })
      ) : (
        <section className="empty-state compact">
          <strong>No parts or questions were extracted.</strong>
          <p>Analyze the document again or confirm this empty preview and add questions manually.</p>
        </section>
      )}

      <details className="source-block raw-preview" onToggle={event => setShowRaw(event.currentTarget.open)}>
        <summary>View full JSON</summary>
        {showRaw && <pre>{rawJson}</pre>}
      </details>

      <div className="preview-actions">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!confirmed || saving || body.parts?.length === 0) return;
            await onAction(confirmPath, 'POST', body);
          }}
        >
          <label className="privacy-consent">
            <input
              type="checkbox"
              disabled={saving || body.parts?.length === 0}
              checked={confirmed}
              onChange={(event) => setConfirmed(event.currentTarget.checked)}
              required
            />
            <span>{body.parts?.length === 0 ? 'Select at least one part to save.' :
              `I’ve checked my selection and want to save ${countLabel(body.parts?.length ?? selection.length, 'part')} (${countLabel(questionCount, 'question')}) to my Library.`}</span>
          </label>
          <button className="button button-primary" type="submit" disabled={!confirmed || saving}>
            {actionPath === confirmPath ? 'Saving…' : 'Confirm and save'} <span aria-hidden="true">→</span>
          </button>
        </form>

        <ConfirmButton
          disabled={saving}
          message="Discard this preview and resend the document to OpenAI or Gemini for analysis?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}/retry-preview`)}
        >
          Analyze again
        </ConfirmButton>
      </div>
    </>
  );
}

const GroupQuestions = memo(function GroupQuestions({ group }: { group: PreviewGroup }) {
  return (
    <>
      {group.instructions ? (
        <p className="preview-instructions">{group.instructions}</p>
      ) : null}
      {locationNote(group.source_ref, 'Question group source')}

      {group.questions.length ? (
        group.questions.map((question, questionIndex) => (
          <article
            className="preview-question"
            key={`${question.number}-${questionIndex}`}
          >
            <header>
              <strong>Question {question.number}</strong>
              {locationNote(question.source_ref)}
            </header>
            <p>{question.prompt || 'No question text was extracted.'}</p>
            {question.options.length ? (
              <ul className="preview-options">
                {question.options.map((option, optionIndex) => (
                  <li key={`${option.key}-${optionIndex}`}>
                    <strong>{option.key}</strong>
                    <span>{option.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="preview-answer">
              <span>Answer from the document ·</span>{' '}
              {question.answer_text || 'No answer key found'}{' '}
              {locationNote(question.answer_source_ref)}
            </p>
          </article>
        ))
      ) : (
        <p className="muted">This group has no questions.</p>
      )}
    </>
  );
});
