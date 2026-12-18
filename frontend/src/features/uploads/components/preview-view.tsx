import { useState } from 'react';
import { ConfirmButton, ITEM_TYPES, SKILL_NAMES, StatusBadge } from '../../../components/layout';
import type { Detail } from '../../../types/upload.types';
import type { Preview } from '../../../types/exam.types';
import { locationNote, providerName } from '../../../utils/formatters';
import { confirmation, type PartSelection } from '../selection';
import { SourceDownloadButton } from './source-download-button';

export function PreviewView({
  detail,
  preview,
  onAction,
}: {
  detail: Detail;
  preview: Preview;
  onAction: (path: string, method?: string, body?: unknown) => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const upload = detail.upload;
  const extraction = preview.extraction;
  const [saving, setSaving] = useState(false);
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
          <strong>Cần chú ý</strong>
          <ul>
            {extraction.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <section className="detail-hero">
        <div>
          <div className="eyebrow">PREVIEW AI · CHƯA LƯU VÀO CÂU HỎI</div>
          <h1>{upload.display_title || upload.original_name}</h1>
          <p>
            {upload.original_name} · {providerName(preview.provider)} /{' '}
            {preview.model} · {questionCount} câu đã chọn
          </p>
          {extraction.document_title ? (
            <p className="muted">Tiêu đề nhận diện: {extraction.document_title}</p>
          ) : null}
        </div>
        <StatusBadge status={upload.status} />
      </section>

      <div className="detail-actions">
        <SourceDownloadButton upload={upload} />
        <ConfirmButton
          className="button button-danger"
          message="Xoá đề này và preview hiện tại?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}
        >
          Xoá đề
        </ConfirmButton>
      </div>

      <div className="alert alert-info">
        Chọn các phần và nhóm câu muốn lưu. Sau khi xác nhận, bạn cần duyệt từng câu để luyện tập. Muốn lấy lại nội dung đã bỏ qua, bạn cần tải lại tệp.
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
                {stimulus.title || 'Ngữ cảnh chưa có tiêu đề'}{' '}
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
                  Lưu phần {number}
                </label>
                {selection.length > 1 && part.groups.some(keep => keep !== null) && (
                  <button type="button" className="text-button" disabled={saving}
                    aria-label={`Chỉ chọn phần này · Phần ${number}`}
                    onClick={() => selectOnly(stimulusIndex)}>
                    Chỉ chọn phần này
                  </button>
                )}
                <label>
                  Tên phần {number} (tuỳ chọn)
                  <input type="text" maxLength={120} disabled={!part.selected || saving}
                    placeholder={stimulus.title || 'Ví dụ: Reading Passage 2'} value={part.title}
                    onChange={event => change(stimulusIndex, { title: event.currentTarget.value })} />
                </label>
              </div>
              {locationNote(stimulus.source_ref)}
              <pre>{stimulus.content || 'Không trích xuất được nội dung stimulus.'}</pre>

              {stimulus.groups.map((group, groupIndex) => (
                <section className="preview-group" key={`${group.skill}-${groupIndex}`}>
                  <label className="part-check">
                    <input type="checkbox" checked={part.selected && !!part.groups[groupIndex]}
                      disabled={!part.selected || saving || !group.questions.length}
                      onChange={() => {
                        const groups = part.groups.map((keep, i) => i === groupIndex ? !keep : keep);
                        change(stimulusIndex, { groups, selected: groups.some(Boolean) });
                      }} />
                    Phần {number}, nhóm {groupIndex + 1} · {group.questions.length} câu ·{' '}
                    {SKILL_NAMES[group.skill] ?? 'Chưa xác định'} ·{' '}
                    {ITEM_TYPES[group.task_type] ?? 'Chưa phân loại'}
                  </label>
                  {group.instructions ? (
                    <p className="preview-instructions">{group.instructions}</p>
                  ) : null}
                  {locationNote(group.source_ref, 'Nguồn nhóm câu hỏi')}

                  {group.questions.length ? (
                    group.questions.map((question, questionIndex) => (
                      <article
                        className="preview-question"
                        key={`${question.number}-${questionIndex}`}
                      >
                        <header>
                          <strong>Câu {question.number}</strong>
                          {locationNote(question.source_ref)}
                        </header>
                        <p>{question.prompt || 'Chưa trích xuất được nội dung câu hỏi.'}</p>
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
                          <span>Đáp án nguồn:</span>{' '}
                          {question.answer_text || 'Không thấy answer key trong nguồn'}{' '}
                          {locationNote(question.answer_source_ref)}
                        </p>
                      </article>
                    ))
                  ) : (
                    <p className="muted">Nhóm này chưa có câu hỏi.</p>
                  )}
                </section>
              ))}
            </details>
          );
        })
      ) : (
        <section className="empty-state compact">
          <strong>Không trích xuất được stimulus hoặc câu hỏi.</strong>
          <p>Bạn có thể phân tích lại hoặc xác nhận preview rỗng, rồi thêm câu thủ công.</p>
        </section>
      )}

      <details className="source-block raw-preview">
        <summary>Xem JSON đầy đủ</summary>
        <pre>{JSON.stringify(extraction, null, 2)}</pre>
      </details>

      <div className="preview-actions">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!confirmed || saving || body.parts?.length === 0) return;
            setSaving(true);
            try {
              await onAction(`/api/uploads/${upload.id}/confirm`, 'POST', body);
            } finally {
              setSaving(false);
            }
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
            <span>{body.parts?.length === 0 ? 'Chọn ít nhất một phần để lưu.' :
              `Tôi đã xem và muốn lưu ${body.parts?.length ?? selection.length} phần (${questionCount} câu) vào thư viện.`}</span>
          </label>
          <button className="button button-primary" type="submit" disabled={!confirmed || saving}>
            {saving ? 'Đang lưu…' : 'Xác nhận preview và lưu'} <span aria-hidden="true">→</span>
          </button>
        </form>

        <ConfirmButton
          message="Bỏ preview này và gửi lại tài liệu đến OpenAI; Gemini sẽ được thử nếu OpenAI lỗi?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}/retry-preview`)}
        >
          Phân tích lại
        </ConfirmButton>
      </div>
    </>
  );
}
