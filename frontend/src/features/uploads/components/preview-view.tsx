import { useState } from 'react';
import { ConfirmButton, ITEM_TYPES, SKILL_NAMES, StatusBadge } from '../../../components/layout';
import type { Detail } from '../../../types/upload.types';
import type { Preview } from '../../../types/exam.types';
import { locationNote, providerName } from '../../../utils/formatters';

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
  const questionCount = extraction.stimuli.reduce(
    (sum, stimulus) =>
      sum +
      stimulus.groups.reduce(
        (subtotal, group) => subtotal + group.questions.length,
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
            {preview.model} · {questionCount} câu dự kiến
          </p>
          {extraction.document_title ? (
            <p className="muted">Tiêu đề nhận diện: {extraction.document_title}</p>
          ) : null}
        </div>
        <StatusBadge status={upload.status} />
      </section>

      <div className="detail-actions">
        <a className="button button-secondary" href={`/api/uploads/${upload.id}/source`}>
          Tải file gốc
        </a>
        <ConfirmButton
          className="button button-danger"
          message="Xoá đề này và preview hiện tại?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}
        >
          Xoá đề
        </ConfirmButton>
      </div>

      <div className="alert alert-info">
        Hãy rà soát passage, nhóm câu, lựa chọn, đáp án và vị trí nguồn. Chỉ khi bạn xác nhận, cấu trúc này mới được ghi vào các bảng câu hỏi; sau đó từng câu vẫn cần được duyệt để luyện tập.
      </div>

      {extraction.stimuli.length ? (
        extraction.stimuli.map((stimulus, stimulusIndex) => (
          <details
            className="source-block preview-stimulus"
            open
            key={`${stimulus.title}-${stimulusIndex}`}
          >
            <summary>
              {stimulus.title || 'Ngữ cảnh chưa có tiêu đề'}{' '}
              <span>{stimulus.kind}</span>
            </summary>
            {locationNote(stimulus.source_ref)}
            <pre>{stimulus.content || 'Không trích xuất được nội dung stimulus.'}</pre>

            {stimulus.groups.map((group, groupIndex) => (
              <section className="preview-group" key={`${group.skill}-${groupIndex}`}>
                <div className="eyebrow">
                  {SKILL_NAMES[group.skill] ?? 'Chưa xác định'} ·{' '}
                  {ITEM_TYPES[group.task_type] ?? 'Chưa phân loại'}
                </div>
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
        ))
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
          onSubmit={(event) => {
            event.preventDefault();
            void onAction(`/api/uploads/${upload.id}/confirm`, 'POST', { confirmed });
          }}
        >
          <label className="privacy-consent">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.currentTarget.checked)}
              required
            />
            <span>Tôi đã xem preview và muốn lưu cấu trúc này vào thư viện.</span>
          </label>
          <button className="button button-primary" type="submit">
            Xác nhận preview và lưu <span aria-hidden="true">→</span>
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
