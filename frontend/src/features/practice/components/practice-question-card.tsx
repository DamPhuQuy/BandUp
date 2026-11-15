import type { FormEvent } from 'react';
import type { PracticeItem } from '../../../types/practice.types';
import { decodeOptions } from '../../../utils/formatters';

export function PracticeQuestionCard({
  item,
  answer,
  answers,
  busy,
  onAnswerChange,
  onAnswersChange,
  onSubmit,
}: {
  item: PracticeItem;
  answer: string;
  answers: string[];
  busy: boolean;
  onAnswerChange: (val: string) => void;
  onAnswersChange: (updater: (curr: string[]) => string[]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const options = decodeOptions(item.options_json);
  const multi = item.task_type === 'multiple_choice_multi';
  const contextContent = item.stimulus_content?.trim();

  return (
    <>
      {contextContent ? (
        <details className="practice-context">
          <summary>{item.stimulus_title || 'Ngữ cảnh'}</summary>
          <pre>{contextContent}</pre>
        </details>
      ) : null}

      <article className="practice-question">
        <div className="question-number">CÂU {item.number}</div>
        <h2>{item.prompt}</h2>

        <form onSubmit={onSubmit}>
          {options.length ? (
            <div className="answer-options">
              {options.map((option) => (
                <label className="answer-option" key={option.key}>
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    name={multi ? 'answers' : 'answer'}
                    value={option.key}
                    checked={multi ? answers.includes(option.key) : answer === option.key}
                    onChange={(event) => {
                      const isChecked = event.currentTarget.checked;
                      if (multi) {
                        onAnswersChange((current) =>
                          isChecked
                            ? [...current, option.key]
                            : current.filter((value) => value !== option.key),
                        );
                      } else {
                        onAnswerChange(option.key);
                      }
                    }}
                    required={!multi}
                  />
                  <span className="option-key">{option.key}</span>
                  <span>{option.text}</span>
                </label>
              ))}
            </div>
          ) : (
            <label className="answer-text">
              Your answer
              <input
                type="text"
                name="answer"
                maxLength={500}
                required
                autoComplete="off"
                value={answer}
                onChange={(event) => onAnswerChange(event.currentTarget.value)}
              />
            </label>
          )}

          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Gửi câu trả lời'} <span>→</span>
          </button>
        </form>

        <p className="fine-print">
          Phiên luyện không tạo điểm band. Câu không có đáp án trong file sẽ được lưu nhưng không tự chấm.
        </p>
      </article>
    </>
  );
}
