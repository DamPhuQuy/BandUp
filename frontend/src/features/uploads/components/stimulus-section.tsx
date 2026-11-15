import type { StimulusRecord } from '../../../types/exam.types';

export function StimulusSection({ stimuli }: { stimuli?: StimulusRecord[] }) {
  return (
    <section className="panel source-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">NGỮ CẢNH ĐƯỢC TRÍCH XUẤT</div>
          <h2>Passage và hướng dẫn</h2>
        </div>
        <span className="count-pill">{stimuli?.length ?? 0} phần</span>
      </div>

      {(stimuli ?? []).length ? (
        stimuli?.map((stimulus) => (
          <details className="source-block" key={stimulus.id}>
            <summary>
              {stimulus.title}
              <span>{stimulus.content.length} ký tự</span>
            </summary>
            <pre>{stimulus.content}</pre>
          </details>
        ))
      ) : (
        <p className="muted">Chưa trích xuất được nội dung.</p>
      )}
    </section>
  );
}
